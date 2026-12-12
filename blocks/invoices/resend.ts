// Send again (docs/invoices-block.md §3c): email an approved invoice again,
// by hand. Overdue and still owing, it goes as a reminder. Send with Grid and
// the copy mode: Grid emails the kept PDF (with Xero's pay link when there is
// one). Send with Xero: Xero emails it again to the contact, as it did first.

import { app, badRequest, conflict, isHttpError, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import type { InvoiceSnapshot } from "./maths";
import { isReminder, sendAgainEmail } from "./resend-email";
import { invoicePdfFile } from "./service";
import { linkForEmail, linkView } from "./files-link";
import type { SendAgainInput } from "./validation";

const MOD = "invoices";

export async function sendAgain(ctx: RequestContext, invoiceId: string, input: SendAgainInput) {
  const companyId = requireCompany(ctx);
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, companyId, deletedAt: null } });
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status === "DRAFT") throw conflict("Approve it first: a draft hasn't been sent.");
  if (invoice.status === "VOID") throw conflict("A voided invoice isn't sent again.");
  if (invoice.status === "WAITING" || !invoice.snapshot) throw conflict("It's still on its way to Xero. Send again once it's there.");
  const snapshot = { ...(invoice.snapshot as unknown as InvoiceSnapshot), number: invoice.number };
  const owingCents = Math.max(0, invoice.totalCents - invoice.paidCents);
  const reminder = isReminder({ status: invoice.status, dueDate: invoice.dueDate, owingCents });
  const what = reminder ? "Reminder" : "Copy";

  // Send with Xero: Xero emails it again, to the contact's email in Xero.
  if (invoice.sendWith === "XERO") {
    if (!ctx.enabledBlocks.has("xero")) throw conflict("This invoice is sent by Xero, but the Xero Block is off. Turn it on, or download the PDF and send it yourself.");
    const result = await app().events.emit("invoices.sendAgain", { invoiceId }, { emittedBy: MOD, companyId, actorId: ctx.userId });
    if (!result.ran.includes("xero")) {
      const after = await db.invoice.findUnique({ where: { id: invoiceId }, select: { externalError: true } });
      await log(invoiceId, ctx.userId, `${what} couldn't be emailed by Xero: ${after?.externalError ?? "Xero said no"}`);
      throw badRequest(`Xero couldn't email it: ${after?.externalError ?? "try again in a minute"}.`);
    }
    await recordSent(ctx, invoice, `${what} emailed by Xero to the contact's email`, { by: "xero", reminder });
    return;
  }

  const to = input.to || invoice.sentTo || null;
  if (!to) throw badRequest("Who should it go to?");
  const failed = (reason: string) => log(invoiceId, ctx.userId, `${what} couldn't be emailed to ${to}: ${reason}`);
  if (!(await app().mail.configured({ companyId }))) {
    await failed("email isn't set up on this server (Settings › Email)");
    throw badRequest("Email isn't set up on this server yet (Settings › Email). Download the PDF and send it yourself.");
  }
  try {
    // The kept PDF (as approved), or drawn again from the same snapshot if it's missing.
    const { pdf } = await invoicePdfFile(ctx, invoiceId);
    // The files link (§3d) goes too while it works, and this address can then get a code.
    const live = await linkView(companyId, invoiceId);
    const url = live?.working ? await linkForEmail(companyId, invoiceId, to) : null;
    const count = url ? await db.invoiceAttachment.count({ where: { invoiceId, fileId: { not: null } } }) : 0;
    const email = sendAgainEmail(snapshot, { status: invoice.status, dueDate: invoice.dueDate, owingCents, paidCents: invoice.paidCents, message: input.message ?? null, payLink: invoice.externalUrl, filesLink: url ? { url, count } : null });
    await app().mail.send(
      {
        to,
        replyTo: snapshot.preparedBy.email || undefined,
        subject: email.subject,
        text: email.text,
        template: email.template,
        // Opened and clicks show on the invoice's Emails card (docs/business-email.md "Email tracking").
        track: { blockId: MOD, recordId: invoiceId, kind: `${reminder ? "Reminder for " : ""}Invoice ${snapshot.number ?? ""}`.trim(), projectId: invoice.projectId, sentById: ctx.userId },
        signature: { userId: ctx.userId, designId: input.signatureDesignId ?? null },
        attachments: [{ filename: `${snapshot.number ?? "Invoice"}.pdf`, content: new Uint8Array(pdf), contentType: "application/pdf" }],
      },
      { companyId },
    );
  } catch (error) {
    await failed(error instanceof Error ? error.message : "the email server said no");
    if (isHttpError(error)) throw error;
    throw badRequest("It couldn't be emailed. History below says why. Try again, or download the PDF and send it yourself.");
  }
  await recordSent(ctx, invoice, `${what} emailed to ${to}`, { by: "grid", to, reminder });
}

async function log(invoiceId: string, userId: string | null, note: string) {
  await db.invoiceEvent.create({ data: { invoiceId, type: "SENT_AGAIN", byUserId: userId, note } });
}

async function recordSent(ctx: RequestContext, invoice: { id: string; companyId: string; projectId: string | null; number: string | null }, note: string, details: { by: string; to?: string; reminder: boolean }) {
  await db.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id: invoice.id }, data: { resentCount: { increment: 1 }, lastResentAt: new Date() } });
    await tx.invoiceEvent.create({ data: { invoiceId: invoice.id, type: "SENT_AGAIN", byUserId: ctx.userId, note } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId: invoice.companyId,
      projectId: invoice.projectId,
      entityType: "Invoice",
      entityId: invoice.id,
      action: details.reminder ? "reminder_sent" : "sent_again",
      diff: { number: invoice.number, ...details },
    });
  });
}
