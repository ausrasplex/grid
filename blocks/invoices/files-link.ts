// The files link (docs/invoices-block.md §3d): /i/<token>, the approved
// invoice and its attachments for the client, without signing in.
//
// Nothing shows until a code is typed in. The code is only ever emailed to
// an address this invoice was emailed to (shown partly hidden, picked from
// a list: there's no box to type an address), so a forwarded link can't be
// opened by someone else. The right code leaves a cookie so that phone or
// computer can come back for 30 days (or 12 hours, if they untick Remember).
//
// The link stops working when the invoice is voided or deleted, when it's
// turned off (or a new link is made), and once the invoice has been paid in
// full for Settings › Invoicing's days. That's worked out every time, from
// the payments, so a payment taken off brings it back.
//
// The token is stored hashed (to find it) and encrypted (to copy it again),
// like Wallet and plan links.

import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { HttpError, app, badRequest, conflict, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, decryptSecret, encryptSecret, openStoredFile, publicUrl, readStoredFile, type Tx } from "@grid/db";
import { formatMoney } from "@grid/block-quotes";
import type { InvoiceSnapshot } from "./maths";
import { addRecipient, cookieName, cookieRecipient, cookieValue, filesLinkPath, linkEndsAt, maskEmail, sha256 } from "./files-link-rules";

export { filesLinkEmailLines } from "./files-link-rules";

const MOD = "invoices";
const DAY = 86_400_000;
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
export const CODES_PER_HOUR = 5;
export const REMEMBER_DAYS = 30;
export const VISIT_HOURS = 12;
/** One "Opened" a phone or computer every 10 minutes is plenty for History. */
const OPENED_EVERY_MINUTES = 10;


// ---------------------------------------------------------------------
// The business's side: made at Approve, on the invoice page
// ---------------------------------------------------------------------

async function settingsDays(companyId: string, tx: Tx = db) {
  return (await tx.invoiceSettings.findUnique({ where: { companyId }, select: { filesLinkDaysAfterPaid: true } }))?.filesLinkDaysAfterPaid ?? null;
}

async function lastPaidOn(invoiceId: string, tx: Tx = db) {
  return (await tx.invoicePayment.findFirst({ where: { invoiceId }, orderBy: { paidOn: "desc" }, select: { paidOn: true } }))?.paidOn ?? null;
}

/** The invoice's working link, if it has one. */
async function currentLink(invoiceId: string, tx: Tx = db) {
  return tx.invoiceFilesLink.findFirst({ where: { invoiceId, revokedAt: null }, orderBy: { createdAt: "desc" } });
}

/**
 * A new link for the invoice (Approve, or New link). The old one stops.
 * Returns the full address to put in the email.
 */
export async function makeLink(tx: Tx, input: { companyId: string; invoiceId: string; recipients: string[]; userId: string | null }): Promise<string> {
  const previous = await currentLink(input.invoiceId, tx);
  if (previous) await tx.invoiceFilesLink.update({ where: { id: previous.id }, data: { revokedAt: new Date() } });
  const token = randomBytes(32).toString("base64url");
  await tx.invoiceFilesLink.create({
    data: {
      invoiceId: input.invoiceId,
      companyId: input.companyId,
      tokenHash: sha256(token),
      tokenEnc: encryptSecret(token),
      recipients: previous ? previous.recipients.reduce(addRecipient, input.recipients) : input.recipients,
      cookieSecret: randomBytes(24).toString("base64url"),
      createdById: input.userId,
    },
  });
  return publicUrl(filesLinkPath(token));
}

/** The working link's address, for an email (Send again), adding who it's going to. Null when there isn't one. */
export async function linkForEmail(companyId: string, invoiceId: string, to: string | null): Promise<string | null> {
  const link = await currentLink(invoiceId);
  if (!link) return null;
  if (to) {
    const recipients = addRecipient(link.recipients, to);
    if (recipients.length !== link.recipients.length) await db.invoiceFilesLink.update({ where: { id: link.id }, data: { recipients } });
  }
  return publicUrl(filesLinkPath(decryptSecret(link.tokenEnc)));
}

const PAGE_EVENTS: Record<string, string> = {
  CODE_SENT: "Code sent",
  CODE_WRONG: "Wrong code typed",
  CODE_OK: "Code typed in",
  OPENED: "Opened",
  DOWNLOADED: "Downloaded",
  DOWNLOADED_ALL: "Downloaded all",
  PDF: "Downloaded the invoice",
};

/** The link as the invoice page shows it: the address, whether it works, who can get codes, the latest happenings. */
export async function linkView(companyId: string, invoiceId: string) {
  const link = await currentLink(invoiceId);
  if (!link) return null;
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, companyId }, select: { status: true, deletedAt: true } });
  if (!invoice) return null;
  const endsAt = linkEndsAt({ status: invoice.status, lastPaidOn: await lastPaidOn(invoiceId), daysAfterPaid: await settingsDays(companyId) });
  const events = await db.invoiceFilesLinkEvent.findMany({ where: { linkId: link.id }, orderBy: { at: "desc" }, take: 30 });
  return {
    url: publicUrl(filesLinkPath(decryptSecret(link.tokenEnc))),
    working: invoice.status !== "VOID" && !invoice.deletedAt && (!endsAt || endsAt.getTime() > Date.now()),
    endsAt,
    recipients: link.recipients,
    openCount: link.openCount,
    lastOpenedAt: link.lastOpenedAt,
    events: events.map((event) => ({ id: event.id, what: PAGE_EVENTS[event.type] ?? event.type, note: event.note, at: event.at, ip: event.ip, device: event.userAgent })),
  };
}
export type FilesLinkView = NonNullable<Awaited<ReturnType<typeof linkView>>>;

/** Turn off link: it stops straight away. */
export async function turnOffLink(ctx: RequestContext, invoiceId: string) {
  const companyId = requireCompany(ctx);
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, companyId, deletedAt: null }, select: { id: true, projectId: true, number: true } });
  if (!invoice) throw notFound("Invoice not found");
  const link = await currentLink(invoiceId);
  if (!link) return;
  await db.$transaction(async (tx) => {
    await tx.invoiceFilesLink.update({ where: { id: link.id }, data: { revokedAt: new Date() } });
    await tx.invoiceEvent.create({ data: { invoiceId, type: "FILES_LINK", byUserId: ctx.userId, note: "Files link turned off" } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: invoiceId, action: "files_link_turned_off", diff: { number: invoice.number } });
  });
}

/** New link: the old one stops; Send again emails the new one. */
export async function newLink(ctx: RequestContext, invoiceId: string) {
  const companyId = requireCompany(ctx);
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, companyId, deletedAt: null }, select: { id: true, status: true, projectId: true, number: true, sentTo: true, clientId: true } });
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status === "DRAFT" || invoice.status === "VOID") throw conflict("Only an approved invoice has a files link");
  if (!(await db.invoiceAttachment.count({ where: { invoiceId, fileId: { not: null } } }))) throw conflict("This invoice has no attachments to share");
  const previous = await db.invoiceFilesLink.findFirst({ where: { invoiceId }, orderBy: { createdAt: "desc" }, select: { recipients: true } });
  const recipients = addRecipient(previous?.recipients ?? [], invoice.sentTo);
  if (!recipients.length) throw conflict("Email the invoice to the client first: codes only go to an address it was sent to.");
  await db.$transaction(async (tx) => {
    await makeLink(tx, { companyId, invoiceId, recipients, userId: ctx.userId });
    await tx.invoiceEvent.create({ data: { invoiceId, type: "FILES_LINK", byUserId: ctx.userId, note: "New files link made (the old one stopped working)" } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: invoiceId, action: "files_link_made", diff: { number: invoice.number } });
  });
}

// ---------------------------------------------------------------------
// The link itself (nobody signed in)
// ---------------------------------------------------------------------

export interface Caller {
  ip: string | null;
  userAgent: string | null;
}

/** The link behind a token, if it still works. Anything wrong is the same 404. */
async function liveLink(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) throw notFound();
  const link = await db.invoiceFilesLink.findUnique({ where: { tokenHash: sha256(token) } });
  if (!link || link.revokedAt) throw notFound();
  const invoice = await db.invoice.findFirst({ where: { id: link.invoiceId, deletedAt: null } });
  if (!invoice || invoice.status === "DRAFT" || invoice.status === "VOID" || !invoice.snapshot) throw notFound();
  const endsAt = linkEndsAt({ status: invoice.status, lastPaidOn: await lastPaidOn(invoice.id), daysAfterPaid: await settingsDays(link.companyId) });
  if (endsAt && endsAt.getTime() <= Date.now()) throw notFound();
  return { link, invoice, endsAt };
}

async function logPage(linkId: string, type: string, who: Caller, note: string | null, tx: Tx = db) {
  await tx.invoiceFilesLinkEvent.create({ data: { linkId, type, note, ip: who.ip, userAgent: who.userAgent?.slice(0, 500) ?? null } });
}

/** Settings › Activity, with the client's address as who did it. */
async function logActivity(tx: Tx, input: { companyId: string; projectId: string | null; invoiceId: string; action: string; client: string; number: string | null; details?: Record<string, unknown> }) {
  await audit(tx, {
    blockId: MOD,
    actorId: null,
    companyId: input.companyId,
    projectId: input.projectId,
    entityType: "InvoiceFilesLink",
    entityId: input.invoiceId,
    action: input.action,
    diff: { client: input.client, invoice: input.number, ...input.details } as never,
  });
}

/** The business's name, for the page before the code (and its logo, if it has one). */
async function businessOf(companyId: string) {
  const [company, theme] = await Promise.all([
    db.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true } }),
    db.docTheme.findUnique({ where: { companyId }, select: { logoFileId: true } }),
  ]);
  return { name: company.name, hasLogo: !!theme?.logoFileId };
}

export interface LockedFilesView {
  locked: true;
  token: string;
  business: { name: string; hasLogo: boolean };
  number: string | null;
  /** Where the code can go, partly hidden, in the order the page sends back. */
  recipients: string[];
}

export interface OpenFilesView {
  locked: false;
  token: string;
  business: { name: string; hasLogo: boolean };
  invoice: {
    number: string | null;
    documentTitle: string;
    title: string;
    issueDate: string;
    dueDate: string | null;
    total: string;
    owing: string | null;
    paid: boolean;
    siteAddress: string | null;
  };
  attachments: { id: string; name: string; group: string; title: string; detail: string | null; kind: string; size: number | null; width: number | null; height: number | null }[];
  endsAt: Date | null;
}

/**
 * What /i/<token> shows: the code box, or (once this browser has typed a
 * code in) the invoice and its files. Records each opening.
 */
export async function openFilesLink(token: string, cookie: (name: string) => string | undefined, who: Caller): Promise<LockedFilesView | OpenFilesView> {
  const { link, invoice, endsAt } = await liveLink(token);
  const business = await businessOf(link.companyId);
  const recipientIndex = cookieRecipient(token, link.cookieSecret, cookie(cookieName(link.tokenHash)));
  if (recipientIndex == null || !link.recipients[recipientIndex]) {
    return { locked: true, token, business, number: invoice.number, recipients: link.recipients.map(maskEmail) };
  }
  const snapshot = invoice.snapshot as unknown as InvoiceSnapshot;
  const money = (cents: number) => formatMoney(cents, snapshot.tax.currency, snapshot.tax.locale);
  const rows = await db.invoiceAttachment.findMany({ where: { invoiceId: invoice.id, fileId: { not: null } }, orderBy: { sort: "asc" } });
  const files = await db.storedFile.findMany({ where: { id: { in: rows.map((row) => row.fileId!) }, purgedAt: null }, select: { id: true, width: true, height: true } });
  const fileById = new Map(files.map((file) => [file.id, file]));

  const recent = await db.invoiceFilesLinkEvent.findFirst({
    where: { linkId: link.id, type: "OPENED", ip: who.ip, userAgent: who.userAgent?.slice(0, 500) ?? null, at: { gt: new Date(Date.now() - OPENED_EVERY_MINUTES * 60_000) } },
    select: { id: true },
  });
  if (!recent) {
    const client = link.recipients[recipientIndex]!;
    await db.$transaction(async (tx) => {
      await logPage(link.id, "OPENED", who, client, tx);
      await tx.invoiceFilesLink.update({ where: { id: link.id }, data: { openCount: { increment: 1 }, lastOpenedAt: new Date() } });
      await logActivity(tx, { companyId: link.companyId, projectId: invoice.projectId, invoiceId: invoice.id, action: "opened", client, number: invoice.number });
    });
  }
  const owingCents = Math.max(0, snapshot.totals.totalCents - invoice.paidCents);
  return {
    locked: false,
    token,
    business,
    invoice: {
      number: invoice.number,
      documentTitle: snapshot.documentTitle,
      title: snapshot.title,
      issueDate: snapshot.issueDate,
      dueDate: snapshot.dueDate,
      total: money(snapshot.totals.totalCents),
      owing: invoice.status === "PAID" ? null : money(owingCents),
      paid: invoice.status === "PAID",
      siteAddress: snapshot.siteAddress,
    },
    attachments: rows.flatMap((row) => {
      const file = fileById.get(row.fileId!);
      if (!file) return [];
      return [{ id: row.id, name: row.fileName ?? row.title, group: row.groupName, title: row.title, detail: row.detail, kind: row.kind, size: row.size, width: file.width, height: file.height }];
    }),
    endsAt,
  };
}

/** Send me a code: to one of the addresses the invoice went to (its place in the list). */
export async function sendCode(token: string, recipientIndex: number, who: Caller) {
  const { link, invoice } = await liveLink(token);
  const to = link.recipients[recipientIndex];
  if (!to) throw badRequest("Pick the address the invoice was sent to");
  const sentLastHour = await db.invoiceFilesLinkEvent.count({ where: { linkId: link.id, type: "CODE_SENT", at: { gt: new Date(Date.now() - 3_600_000) } } });
  if (sentLastHour >= CODES_PER_HOUR) throw new HttpError(429, "too_many", "That's a lot of codes. Wait a while and try again.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const business = await businessOf(link.companyId);
  await db.invoiceFilesLink.update({
    where: { id: link.id },
    data: { codeHash: sha256(`${link.id}:${recipientIndex}:${code}`), codeSentTo: to, codeExpiresAt: new Date(Date.now() + CODE_MINUTES * 60_000), codeAttempts: 0 },
  });
  const what = `${invoice.number ? `invoice ${invoice.number}` : "your invoice"}`;
  await app().mail.send(
    {
      to,
      subject: `${code} is your code to open ${what}`,
      text: `Your code to open ${what} and its photos and files from ${business.name} is:\n\n    ${code}\n\nIt works for ${CODE_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
      // Shows on the invoice's Emails card (docs/business-email.md "Email tracking").
      track: { blockId: MOD, recordId: invoice.id, kind: "Files link code", projectId: invoice.projectId, sentById: null },
      template: { type: "invoices.filesCodeEmail", values: { code, code_minutes: String(CODE_MINUTES), document_what: what } },
    },
    { companyId: link.companyId },
  );
  await db.$transaction(async (tx) => {
    await logPage(link.id, "CODE_SENT", who, to, tx);
    await logActivity(tx, { companyId: link.companyId, projectId: invoice.projectId, invoiceId: invoice.id, action: "code_sent", client: to, number: invoice.number });
  });
  return { sentTo: maskEmail(to), minutes: CODE_MINUTES };
}

/**
 * The code box: the right code sets the cookie (30 days with Remember, else
 * 12 hours; never past the link's end). Five wrong tries and they need a new code.
 */
export async function checkCode(token: string, input: { code: string; remember: boolean }, who: Caller): Promise<Response> {
  const { link, endsAt } = await liveLink(token);
  if (!link.codeHash || !link.codeExpiresAt || !link.codeSentTo) throw conflict("Ask for a code first.");
  if (link.codeAttempts >= CODE_TRIES) throw new HttpError(429, "too_many", "Too many tries. Send a new code.");
  if (link.codeExpiresAt.getTime() < Date.now()) throw conflict("That code has run out. Send a new one.");
  const recipientIndex = link.recipients.findIndex((address) => address === link.codeSentTo);
  const want = Buffer.from(link.codeHash, "hex");
  const got = Buffer.from(sha256(`${link.id}:${recipientIndex}:${input.code.replace(/\D/g, "")}`), "hex");
  if (recipientIndex < 0 || !timingSafeEqual(want, got)) {
    const after = await db.invoiceFilesLink.update({ where: { id: link.id }, data: { codeAttempts: { increment: 1 } }, select: { codeAttempts: true } });
    await logPage(link.id, "CODE_WRONG", who, link.codeSentTo);
    const left = CODE_TRIES - after.codeAttempts;
    throw new HttpError(400, "wrong_code", left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "That code isn't right. Send a new code.");
  }
  await db.$transaction(async (tx) => {
    await tx.invoiceFilesLink.update({ where: { id: link.id }, data: { codeHash: null, codeExpiresAt: null, codeAttempts: 0 } });
    await logPage(link.id, "CODE_OK", who, link.codeSentTo, tx);
  });
  const keepFor = (input.remember ? REMEMBER_DAYS * DAY : VISIT_HOURS * 3_600_000);
  const seconds = Math.max(1, Math.floor(Math.min(keepFor, endsAt ? endsAt.getTime() - Date.now() : keepFor) / 1000));
  // Path "/" so the page (/i/…) and its files (/api/public/invoices/i/…) both get it.
  const cookie = `${cookieName(link.tokenHash)}=${cookieValue(token, link.cookieSecret, recipientIndex)}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
  return Response.json({ opened: true }, { headers: { "set-cookie": cookie, "cache-control": "no-store" } });
}

/** The link, opened by this browser's code: or a 404, the same as a link that doesn't work. */
async function openedLink(token: string, cookie: (name: string) => string | undefined) {
  const live = await liveLink(token);
  const recipientIndex = cookieRecipient(token, live.link.cookieSecret, cookie(cookieName(live.link.tokenHash)));
  if (recipientIndex == null || !live.link.recipients[recipientIndex]) throw notFound();
  return { ...live, client: live.link.recipients[recipientIndex]! };
}

const attachmentHeader = (name: string) => `attachment; filename="${name.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`;

/** One attachment: a small copy (thumb), the screen-sized one (view), or the original as a file (download). */
export async function attachmentResponse(token: string, attachmentId: string, mode: "thumb" | "view" | "download", cookie: (name: string) => string | undefined, who: Caller) {
  const { link, invoice, client } = await openedLink(token, cookie);
  const row = await db.invoiceAttachment.findFirst({ where: { id: attachmentId, invoiceId: invoice.id, fileId: { not: null } } });
  if (!row) throw notFound();
  const file = await db.storedFile.findFirst({ where: { id: row.fileId!, purgedAt: null } });
  if (!file) throw notFound();
  const variant = mode === "download" ? "original" : mode === "thumb" ? "thumb" : "display";
  const { stream, size, mime } = await openStoredFile(file, variant).catch(() => {
    throw notFound();
  });
  if (mode === "download") {
    await db.$transaction(async (tx) => {
      await logPage(link.id, "DOWNLOADED", who, row.fileName ?? row.title, tx);
      await logActivity(tx, { companyId: link.companyId, projectId: invoice.projectId, invoiceId: invoice.id, action: "downloaded", client, number: invoice.number, details: { file: row.fileName ?? row.title } });
    });
  }
  const { Readable } = await import("node:stream");
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "content-type": mime,
      "content-length": String(size),
      // Not kept by the browser: a link that's turned off stops showing them too.
      "cache-control": "private, no-store",
      "content-disposition": mode === "download" ? attachmentHeader(row.fileName ?? "file") : "inline",
    },
  });
}

/** The approved invoice's PDF: the kept copy, or drawn again from what was approved. */
async function invoicePdfBytes(invoice: { id: string; companyId: string; pdfFileId: string | null; snapshot: unknown }) {
  if (invoice.pdfFileId) {
    const file = await db.storedFile.findFirst({ where: { id: invoice.pdfFileId, purgedAt: null } });
    if (file) return readStoredFile(file);
  }
  const { renderInvoicePdf } = await import("./service");
  return renderInvoicePdf(invoice.companyId, invoice.snapshot as InvoiceSnapshot, false);
}

const pdfName = (invoice: { number: string | null }) => `${invoice.number ?? "Invoice"}.pdf`;

export async function invoicePdfResponse(token: string, cookie: (name: string) => string | undefined, who: Caller) {
  const { link, invoice, client } = await openedLink(token, cookie);
  const pdf = await invoicePdfBytes(invoice);
  await db.$transaction(async (tx) => {
    await logPage(link.id, "PDF", who, pdfName(invoice), tx);
    await logActivity(tx, { companyId: link.companyId, projectId: invoice.projectId, invoiceId: invoice.id, action: "downloaded", client, number: invoice.number, details: { file: pdfName(invoice) } });
  });
  return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-length": String(pdf.length), "cache-control": "private, no-store", "content-disposition": attachmentHeader(pdfName(invoice)) } });
}

/** The business's logo, for the page before the code (it's on the invoice anyway). */
export async function logoResponse(token: string) {
  const { link } = await liveLink(token);
  const theme = await db.docTheme.findUnique({ where: { companyId: link.companyId }, select: { logoFileId: true } });
  const file = theme?.logoFileId ? await db.storedFile.findFirst({ where: { id: theme.logoFileId, purgedAt: null } }) : null;
  if (!file) throw notFound();
  const { stream, size, mime } = await openStoredFile(file, "original");
  const { Readable } = await import("node:stream");
  return new Response(Readable.toWeb(stream) as ReadableStream, { headers: { "content-type": mime, "content-length": String(size), "cache-control": "private, max-age=300" } });
}

/**
 * Download all: the invoice PDF and every attachment's original in one .zip,
 * stored as they are (photos and PDFs don't get smaller by zipping), sent as
 * it's made so big jobs don't wait.
 */
export async function zipResponse(token: string, cookie: (name: string) => string | undefined, who: Caller) {
  const { link, invoice, client } = await openedLink(token, cookie);
  const rows = await db.invoiceAttachment.findMany({ where: { invoiceId: invoice.id, fileId: { not: null } }, orderBy: { sort: "asc" } });
  const files = await db.storedFile.findMany({ where: { id: { in: rows.map((row) => row.fileId!) }, purgedAt: null } });
  const fileById = new Map(files.map((file) => [file.id, file]));
  const pdf = await invoicePdfBytes(invoice);
  const { Zip, ZipPassThrough } = await import("fflate");
  const zipName = `${invoice.number ?? "Invoice"} photos and files.zip`;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const zip = new Zip((error, chunk, final) => {
        if (error) return controller.error(error);
        controller.enqueue(chunk);
        if (final) controller.close();
      });
      try {
        const pdfEntry = new ZipPassThrough(pdfName(invoice));
        zip.add(pdfEntry);
        pdfEntry.push(new Uint8Array(pdf), true);
        for (const row of rows) {
          const file = fileById.get(row.fileId!);
          if (!file) continue;
          const entry = new ZipPassThrough(row.fileName ?? row.title);
          zip.add(entry);
          const { stream } = await openStoredFile(file, "original");
          for await (const chunk of stream) entry.push(new Uint8Array(chunk as Buffer));
          entry.push(new Uint8Array(0), true);
        }
        zip.end();
      } catch (error) {
        controller.error(error);
      }
    },
  });
  await db.$transaction(async (tx) => {
    await logPage(link.id, "DOWNLOADED_ALL", who, `${rows.length + 1} files`, tx);
    await logActivity(tx, { companyId: link.companyId, projectId: invoice.projectId, invoiceId: invoice.id, action: "downloaded_all", client, number: invoice.number, details: { files: rows.length + 1 } });
  });
  return new Response(body, { headers: { "content-type": "application/zip", "cache-control": "private, no-store", "content-disposition": attachmentHeader(zipName) } });
}

