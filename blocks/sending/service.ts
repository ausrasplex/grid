// A business's own email server (docs/business-email.md part 2).
//
// Save logs in to the email server with the new details (it doesn't send
// anything). If that works, the business's emails go out through it from
// then on; if not, the answer is kept and shown, and Grid keeps sending
// through the server's email as "<Business> via Grid" until it works.
// Send test sends a real email through the saved details.
//
// Once it's in use there's no quiet fallback: if the business's server
// refuses an email, sending fails with its answer (and it's shown in
// Settings › Business email), so a client never gets an email from a
// different address without anyone knowing.

import "server-only";
import type { Transporter } from "nodemailer";
import { badRequest, fromHeader, requireCompany, type OutgoingMail, type RequestContext } from "@grid/core";
import { audit, db, encryptSecret } from "@grid/db";
import { complete, connectionChanged, fromNameFor, inUse, serverAnswer, type BusinessEmailRow, type ConnectionDetails, type SmtpSecurity } from "./rules";
import { smtpTransport } from "./smtp";
import type { BusinessEmailInput } from "./validation";

const MOD = "sending";

type Row = NonNullable<Awaited<ReturnType<typeof db.companyEmail.findUnique>>>;

const asRule = (row: Row): BusinessEmailRow => ({ ...row, security: row.security as SmtpSecurity });

/** What Settings › Business email shows. Never the password. */
export interface BusinessEmailView {
  enabled: boolean;
  host: string;
  port: number;
  security: SmtpSecurity;
  username: string;
  hasPassword: boolean;
  fromName: string;
  fromAddress: string;
  /** "in-use": emails go through it. "not-checked": saved but hasn't worked yet. "off": the server's email is used. */
  status: "in-use" | "not-checked" | "off";
  verifiedAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
}

function view(row: Row | null): BusinessEmailView {
  if (!row) {
    return { enabled: false, host: "", port: 465, security: "ssl", username: "", hasPassword: false, fromName: "", fromAddress: "", status: "off", verifiedAt: null, lastError: null, lastErrorAt: null };
  }
  const { passwordEnc, companyId: _c, updatedById: _u, createdAt: _created, updatedAt: _updated, ...rest } = row;
  const status = !row.enabled ? "off" : inUse(asRule(row)) ? "in-use" : "not-checked";
  return { ...rest, security: row.security as SmtpSecurity, hasPassword: !!passwordEnc, status };
}

export async function getBusinessEmail(ctx: RequestContext): Promise<BusinessEmailView> {
  return view(await db.companyEmail.findUnique({ where: { companyId: requireCompany(ctx) } }));
}

/** Logs in to the email server without sending anything. Null when it worked, else its answer. */
async function tryLogin(details: ConnectionDetails): Promise<string | null> {
  try {
    await smtpTransport(details).verify();
    return null;
  } catch (error) {
    return serverAnswer(error);
  }
}

export async function saveBusinessEmail(ctx: RequestContext, input: BusinessEmailInput) {
  const companyId = requireCompany(ctx);
  const before = await db.companyEmail.findUnique({ where: { companyId } });
  const { password, ...rest } = input;
  const passwordEnc = password === undefined ? (before?.passwordEnc ?? null) : password === "" ? null : encryptSecret(password);
  const details: ConnectionDetails = { host: rest.host, port: rest.port, security: rest.security, username: rest.username, passwordEnc, fromAddress: rest.fromAddress };
  const changed = connectionChanged(before ? asRule(before) : null, details);

  // Log in now when it's switched on and the details are new (or have never worked).
  const needsCheck = rest.enabled && complete(details) && (changed || !before?.verifiedAt);
  const answer = needsCheck ? await tryLogin(details) : null;
  const verifiedAt = needsCheck ? (answer ? null : new Date()) : changed ? null : (before?.verifiedAt ?? null);
  const errorFields = needsCheck ? { lastError: answer, lastErrorAt: answer ? new Date() : null } : changed ? { lastError: null, lastErrorAt: null } : {};

  const row = await db.$transaction(async (tx) => {
    const data = { ...rest, passwordEnc, verifiedAt, ...errorFields, updatedById: ctx.userId };
    const saved = await tx.companyEmail.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      entityType: "CompanyEmail",
      entityId: companyId,
      action: before?.enabled && !rest.enabled ? "turned_off" : "updated",
      // Never the password: only whether it changed.
      diff: { enabled: rest.enabled, host: rest.host, port: rest.port, security: rest.security, username: rest.username, fromName: rest.fromName, fromAddress: rest.fromAddress, passwordChanged: password !== undefined, works: needsCheck ? !answer : undefined },
    });
    return saved;
  });
  forgetConnection(companyId);
  return view(row);
}

/** Send test: a real email through the saved details. Working marks them as in use. */
export async function sendTestEmail(ctx: RequestContext, to: string): Promise<{ ok: boolean; message?: string; settings: BusinessEmailView }> {
  const companyId = requireCompany(ctx);
  const row = await db.companyEmail.findUnique({ where: { companyId } });
  if (!row || !complete(asRule(row))) throw badRequest("Fill in the email server and the From address, and save, first");
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true } });
  let answer: string | null = null;
  try {
    await smtpTransport(asRule(row)).sendMail({
      from: fromHeader(fromNameFor(row, company.name), row.fromAddress),
      to,
      subject: "Grid test email",
      text: `This is a test from Grid for ${company.name}. If you can read it, your quotes, invoices and alerts will arrive from ${row.fromAddress} too.`,
    });
  } catch (error) {
    answer = serverAnswer(error);
  }
  const updated = await db.$transaction(async (tx) => {
    const saved = await tx.companyEmail.update({
      where: { companyId },
      data: answer ? { lastError: answer, lastErrorAt: new Date() } : { verifiedAt: new Date(), lastError: null, lastErrorAt: null },
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "CompanyEmail", entityId: companyId, action: "tested", diff: { to, works: !answer } });
    return saved;
  });
  forgetConnection(companyId);
  return { ok: !answer, ...(answer ? { message: answer } : {}), settings: view(updated) };
}

// ─── Sending (apps/web/src/lib/mail.ts) ──────────────────────────────────

// One connection per business, made again when its settings are saved.
const connections = new Map<string, { stamp: number; transport: Transporter }>();

function forgetConnection(companyId: string) {
  connections.get(companyId)?.transport.close();
  connections.delete(companyId);
}

/** True when this business's emails go through its own email server. */
export async function businessEmailInUse(companyId: string): Promise<boolean> {
  const row = await db.companyEmail.findUnique({ where: { companyId } });
  return !!row && inUse(asRule(row));
}

/**
 * Sends through the business's own email server when it's in use. Returns
 * false when it isn't (the server's email should send it instead). Throws
 * the email server's answer when it refuses, and keeps it for Settings.
 */
export async function sendThroughBusiness(companyId: string, mail: OutgoingMail): Promise<boolean> {
  const row = await db.companyEmail.findUnique({ where: { companyId } });
  if (!row || !inUse(asRule(row))) return false;
  const company = await db.company.findUnique({ where: { id: companyId }, select: { name: true } });
  const stamp = row.updatedAt.getTime();
  let connection = connections.get(companyId);
  if (!connection || connection.stamp !== stamp) {
    connection?.transport.close();
    connection = { stamp, transport: smtpTransport(asRule(row)) };
    connections.set(companyId, connection);
  }
  try {
    await connection.transport.sendMail({
      from: fromHeader(fromNameFor(row, company?.name ?? ""), row.fromAddress),
      to: mail.to,
      replyTo: mail.replyTo,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: mail.attachments?.map((attachment) => ({ filename: attachment.filename, content: Buffer.from(attachment.content), contentType: attachment.contentType, cid: attachment.cid })),
    });
  } catch (error) {
    const answer = serverAnswer(error);
    // Kept for Settings › Business email (updateMany: never throws if the row has gone).
    await db.companyEmail.updateMany({ where: { companyId }, data: { lastError: answer, lastErrorAt: new Date() } }).catch(() => undefined);
    throw badRequest(`Your business's email server didn't send it: ${answer} (Settings › Domain & mail server)`);
  }
  // Working again: the old answer no longer applies.
  if (row.lastError) await db.companyEmail.updateMany({ where: { companyId }, data: { lastError: null, lastErrorAt: null } }).catch(() => undefined);
  return true;
}

// ─── Deleting a business ────────────────────────────────────────────────

export async function purgeCompanyEmail(companyId: string) {
  forgetConnection(companyId);
  await db.companyEmail.deleteMany({ where: { companyId } });
  // Tracked client emails and their opens (docs/business-email.md "Email tracking").
  await db.sentEmail.deleteMany({ where: { companyId } });
}
