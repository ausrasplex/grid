// Sending email. Every email says who it's from (MailSender in @grid/core):
// Grid itself (sign-in links, password resets, Wallet reminders) or a
// business (quotes, invoices, handover links, alerts to its team).
//
// The email server is set in the app (Settings › Email, server admin), not
// in environment variables, so changing provider is just a form. Without
// one, emails are printed to the server log, which is fine in development
// and for a sole trader who signs in with a password.
//
// A business's email goes through its own email server once it's set up and
// working (the `sending` Block, Settings › Business email). Until then it
// goes through the server's email as "<Business> via Grid", with replies
// going to the business.

import "server-only";
import type { Transporter } from "nodemailer";
import { db, getEmailSettings, type EmailSettings } from "@grid/db";
import { businessEmailInUse, prepareTrackedEmail, sendThroughBusiness, smtpTransport } from "@grid/block-sending";
import { fromHeader, serverSenderHeaders, type BusinessFrom, type MailSender, type OutgoingMail } from "@grid/core";

export type Mail = OutgoingMail;

// Rebuilt whenever the settings are saved (keyed by their save time).
let cached: { stamp: number; transport: Transporter; settings: EmailSettings } | null = null;

export function transportFor(settings: EmailSettings): Transporter {
  return smtpTransport(settings);
}

/** The server's From header, e.g. "Grid" <grid@example.com>. */
export const serverFromHeader = (settings: EmailSettings) => fromHeader(settings.fromName, settings.fromAddress);

/** The server's email, or null when it isn't set up. */
async function serverEmail(): Promise<{ transport: Transporter; settings: EmailSettings } | null> {
  const settings = await getEmailSettings();
  if (!settings.enabled || !settings.host || !settings.fromAddress) return null;
  const stamp = settings.updatedAt?.getTime() ?? 0;
  if (!cached || cached.stamp !== stamp) cached = { stamp, transport: transportFor(settings), settings };
  return cached;
}

/** The business's name and its email from Branding. */
async function businessFrom(companyId: string): Promise<BusinessFrom | null> {
  const [company, branding] = await Promise.all([
    db.company.findUnique({ where: { id: companyId }, select: { name: true } }),
    db.docTheme.findUnique({ where: { companyId }, select: { email: true } }),
  ]);
  if (!company) return null;
  return { name: company.name, email: branding?.email?.trim() || null };
}

/** True when emails from this sender actually leave the server. */
export async function emailConfigured(sender: MailSender = "server"): Promise<boolean> {
  if (sender !== "server" && (await businessEmailInUse(sender.companyId))) return true;
  return !!(await serverEmail());
}

/** Sign-in links are offered when they can be delivered (or in development, via the log). */
export async function signInLinksAvailable(): Promise<boolean> {
  return (await emailConfigured()) || process.env.NODE_ENV !== "production";
}

export async function sendMail(original: Mail, sender: MailSender): Promise<void> {
  // Grid's own emails are never tracked; only a business's emails to clients
  // (docs/business-email.md "Email tracking").
  if (sender === "server" && original.track) original = { ...original, track: undefined };
  const active = await serverEmail();
  // Nothing leaves the server without an email server: nothing to track either.
  const leaves = active || (sender !== "server" && (await businessEmailInUse(sender.companyId)));
  const { mail, forget } = leaves && sender !== "server" ? await prepareTrackedEmail(sender.companyId, original) : { mail: original, forget: async () => undefined };
  try {
    await deliver(mail, sender, active);
  } catch (error) {
    // Not sent: the record mustn't show an email the client never got.
    await forget().catch(() => undefined);
    throw error;
  }
}

async function deliver(mail: Mail, sender: MailSender, active: Awaited<ReturnType<typeof serverEmail>>): Promise<void> {
  // The business's own email server, when it's working. If it refuses, that
  // throws: no quiet switch to the server's address (docs/business-email.md).
  if (sender !== "server" && (await sendThroughBusiness(sender.companyId, mail))) return;
  if (!active) {
    const attachmentsNote = mail.attachments?.length ? `\n  Attachments: ${mail.attachments.map((attachment) => attachment.filename).join(", ")}` : "";
    const fromNote = sender === "server" ? "Grid" : `business ${sender.companyId}`;
    console.log(`\n[mail] No email server is set up (Settings › Email), so this email was not sent.\n  From: ${fromNote}\n  To: ${mail.to}\n  Subject: ${mail.subject}${attachmentsNote}\n\n${mail.text}\n`);
    return;
  }
  const business = sender === "server" ? null : await businessFrom(sender.companyId);
  const headers = serverSenderHeaders(active.settings, business, mail.replyTo);
  await active.transport.sendMail({
    from: headers.from,
    to: mail.to,
    replyTo: headers.replyTo,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    attachments: mail.attachments?.map((attachment) => ({ filename: attachment.filename, content: Buffer.from(attachment.content), contentType: attachment.contentType })),
  });
}
