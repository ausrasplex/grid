// Receipts (docs/invoices-block.md §3a). When an invoice is paid in full,
// however that happened (a payment added in Grid, or Xero telling Grid),
// "invoices.paid" queues "invoices.receipt" and this emails the client a
// receipt with its PDF. Automatically once per invoice; Send receipt on the
// invoice sends it again by hand.

import { app, badRequest, conflict, isHttpError, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Prisma, type Tx } from "@grid/db";
import { getClient } from "@grid/block-clients";
import type { InvoiceSnapshot, ReceiptDetails } from "./maths";
import type { ReceiptDocData } from "./doc/values";
import { receiptEmail } from "./receipt-email";
import { settingsFor, systemContext } from "./service";

const MOD = "invoices";
/** Settings › Document templates (docs/invoices-block.md §3b). */
const RECEIPT_DOC_TYPE = "invoices.receipt";
const cents = (amount: Prisma.Decimal | number) => Math.round(Number(amount) * 100);
const shortDay = (date: Date) => date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

async function logEvent(tx: Tx, invoiceId: string, byUserId: string | null, note: string) {
  await tx.invoiceEvent.create({ data: { invoiceId, type: "RECEIPT", byUserId, note } });
}

async function paidInvoice(companyId: string, invoiceId: string) {
  return db.invoice.findFirst({ where: { id: invoiceId, companyId, deletedAt: null }, include: { payments: { orderBy: { paidOn: "asc" } } } });
}
type PaidInvoice = NonNullable<Awaited<ReturnType<typeof paidInvoice>>>;

/** What was paid and when, for the PDF and the email. */
function receiptDetails(invoice: PaidInvoice, title: string): ReceiptDetails {
  const last = invoice.payments.at(-1);
  return {
    title,
    paidOn: shortDay(last?.paidOn ?? new Date()),
    paidCents: invoice.paidCents,
    payments: invoice.payments.map((payment) => ({ paidOn: shortDay(payment.paidOn), method: payment.method, reference: payment.reference, amountCents: cents(payment.amount) })),
  };
}

/**
 * The receipt PDF, drawn with the business's default Receipt template as it
 * is now (Settings › Document templates). Receipts aren't kept, so unlike
 * the invoice it isn't frozen: the version used is noted when it's emailed.
 */
async function renderReceiptPdf(companyId: string, snapshot: InvoiceSnapshot, receipt: ReceiptDetails) {
  const { chooseTemplate, renderDocumentPdf } = await import("@grid/block-templates/documents");
  const template = await chooseTemplate(companyId, RECEIPT_DOC_TYPE);
  const data: ReceiptDocData = { snapshot, receipt };
  // {signature}: the invoice's, kept at Approve.
  const pdf = await renderDocumentPdf({ companyId, docType: RECEIPT_DOC_TYPE, template: { versionId: template.versionId }, data, generatedBy: snapshot.preparedBy.name, signature: snapshot.signature !== undefined ? snapshot.signature : { userId: snapshot.preparedBy.id ?? null } });
  return { pdf, templateVersionId: template.versionId };
}

/** Where the receipt goes: where the invoice went, else the client's email. */
async function receiptAddress(companyId: string, invoice: PaidInvoice, snapshot: InvoiceSnapshot) {
  if (invoice.sentTo) return invoice.sentTo;
  if (snapshot.client?.email) return snapshot.client.email;
  if (!invoice.clientId) return null;
  const client = await getClient(systemContext(companyId, null), invoice.clientId).catch(() => null);
  return client?.email ?? client?.business?.email ?? null;
}

/**
 * "invoices.receipt" (queued by "invoices.paid"): the automatic receipt.
 * Only when Settings › Invoicing › Email a receipt is on, and only once:
 * paid, then a payment taken off, then paid again doesn't send a second.
 * Why it couldn't go (no email address, email not set up) goes in the
 * invoice's History.
 */
export async function autoReceipt(companyId: string, invoiceId: string) {
  const settings = await settingsFor(companyId);
  if (!settings.receiptOnPaid) return;
  const invoice = await paidInvoice(companyId, invoiceId);
  if (!invoice || invoice.status !== "PAID" || invoice.receiptSentAt || !invoice.snapshot) return;
  const snapshot = invoice.snapshot as unknown as InvoiceSnapshot;
  const to = await receiptAddress(companyId, invoice, snapshot);
  if (!to) {
    await db.$transaction((tx) => logEvent(tx, invoiceId, null, "No receipt emailed: the client has no email address. Use Send receipt once they have one."));
    return;
  }
  if (!(await app().mail.configured({ companyId }))) {
    await db.$transaction((tx) => logEvent(tx, invoiceId, null, "No receipt emailed: email isn't set up on this server (Settings › Email)."));
    return;
  }
  // Claim it first, so two runs at once (Xero's webhook and its 30-minute check) never send two.
  const claimed = await db.invoice.updateMany({ where: { id: invoiceId, companyId, receiptSentAt: null }, data: { receiptSentAt: new Date(), receiptSentTo: to } });
  if (!claimed.count) return;
  try {
    await deliver(companyId, invoice, snapshot, settings, { to, userId: null });
  } catch (error) {
    // Let it be tried again (the job retries), and say why on the invoice.
    await db.invoice.updateMany({ where: { id: invoiceId, companyId }, data: { receiptSentAt: null, receiptSentTo: null } });
    await db.$transaction((tx) => logEvent(tx, invoiceId, null, `Receipt couldn't be emailed: ${error instanceof Error ? error.message : "the email server said no"}`));
    throw error;
  }
}

/** Send receipt on a paid invoice (invoices.send): the first time, or again. */
export async function sendReceipt(companyId: string, invoiceId: string, userId: string, input: { to?: string }) {
  const invoice = await paidInvoice(companyId, invoiceId);
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status !== "PAID" || !invoice.snapshot) throw conflict("A receipt goes on an invoice once it's paid in full");
  const snapshot = invoice.snapshot as unknown as InvoiceSnapshot;
  const to = input.to || (await receiptAddress(companyId, invoice, snapshot));
  if (!to) throw badRequest("Who should it go to?");
  const settings = await settingsFor(companyId);
  // A send that fails goes in History too (who tried, to where, and why), not only on the screen.
  const failed = (reason: string) => db.$transaction((tx) => logEvent(tx, invoiceId, userId, `${settings.receiptTitle} couldn't be emailed to ${to}: ${reason}`));
  if (!(await app().mail.configured({ companyId }))) {
    await failed("email isn't set up on this server (Settings › Email)");
    throw badRequest("Email isn't set up on this server yet (Settings › Email). Download the receipt and send it yourself.");
  }
  try {
    await deliver(companyId, invoice, snapshot, settings, { to, userId });
  } catch (error) {
    await failed(error instanceof Error ? error.message : "the email server said no");
    if (isHttpError(error)) throw error;
    throw badRequest(`The ${settings.receiptTitle.toLowerCase()} couldn't be emailed. History below says why. Try again, or download it and send it yourself.`);
  }
  await db.invoice.update({ where: { id: invoiceId }, data: { receiptSentAt: new Date(), receiptSentTo: to } });
}

async function deliver(
  companyId: string,
  invoice: PaidInvoice,
  snapshot: InvoiceSnapshot,
  settings: { receiptTitle: string; receiptMessage: string | null },
  options: { to: string; userId: string | null },
) {
  const receipt = receiptDetails(invoice, settings.receiptTitle);
  const { pdf, templateVersionId } = await renderReceiptPdf(companyId, snapshot, receipt);
  const email = receiptEmail(snapshot, { title: receipt.title, paidCents: receipt.paidCents, paidOn: receipt.paidOn, message: settings.receiptMessage });
  await app().mail.send(
    {
      to: options.to,
      replyTo: snapshot.preparedBy.email || undefined,
      subject: email.subject,
      text: email.text,
      template: email.template,
      // When the client opens it (docs/business-email.md "Email tracking").
      track: { blockId: MOD, recordId: invoice.id, kind: `${receipt.title} ${snapshot.number ?? ""}`.trim(), projectId: invoice.projectId, sentById: options.userId ?? invoice.approvedById },
      // Sent by itself: the signature of whoever sent the invoice (or Send receipt's person).
      signature: { userId: options.userId ?? snapshot.preparedBy.id ?? invoice.approvedById ?? null },
      attachments: [{ filename: `${snapshot.number ?? "Invoice"} ${receipt.title.toLowerCase()}.pdf`, content: new Uint8Array(pdf), contentType: "application/pdf" }],
    },
    { companyId },
  );
  await db.$transaction(async (tx) => {
    await logEvent(tx, invoice.id, options.userId, `${receipt.title} emailed to ${options.to}${options.userId ? "" : " (paid in full)"}`);
    const { recordRendered } = await import("@grid/block-templates/documents");
    await recordRendered(tx, { companyId, docType: RECEIPT_DOC_TYPE, recordId: invoice.id, templateVersionId, fileId: null, userId: options.userId });
    await audit(tx, {
      blockId: MOD,
      actorId: options.userId,
      companyId,
      projectId: invoice.projectId,
      entityType: "Invoice",
      entityId: invoice.id,
      action: "receipt sent",
      diff: { number: invoice.number, to: options.to, auto: !options.userId, paidCents: receipt.paidCents },
    });
  });
}

/** The receipt PDF to download (a paid invoice only). */
export async function receiptPdf(companyId: string, invoiceId: string) {
  const invoice = await paidInvoice(companyId, invoiceId);
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status !== "PAID" || !invoice.snapshot) throw conflict("A receipt goes on an invoice once it's paid in full");
  const settings = await settingsFor(companyId);
  const snapshot = invoice.snapshot as unknown as InvoiceSnapshot;
  const { pdf } = await renderReceiptPdf(companyId, snapshot, receiptDetails(invoice, settings.receiptTitle));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${`${snapshot.number ?? "Invoice"} ${settings.receiptTitle.toLowerCase()}.pdf`.replace(/[^\w.\- ]/g, "")}"`,
      "cache-control": "private, no-store",
    },
  });
}

/** A paid invoice's receipt for the template editor's preview. */
export async function receiptPreviewData(ctx: RequestContext, invoiceId: string): Promise<ReceiptDocData> {
  const companyId = requireCompany(ctx);
  const invoice = await paidInvoice(companyId, invoiceId);
  if (!invoice) throw notFound("Invoice not found");
  if (!invoice.snapshot) throw conflict("Pick a paid invoice to preview its receipt");
  const settings = await settingsFor(companyId);
  return { snapshot: invoice.snapshot as unknown as InvoiceSnapshot, receipt: receiptDetails(invoice, settings.receiptTitle) };
}
