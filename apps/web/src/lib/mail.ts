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
import { composeEmail } from "@grid/block-templates/emails";
import { freezeSignature } from "@grid/block-templates/signatures";
import { asksForSignature, insertSignatureText, type FrozenSignature } from "@grid/block-templates/signature-rules";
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

/**
 * The business's own design for the email (docs/templates-block.md "Email
 * templates"): subject, words and HTML from its template. If it can't be
 * drawn, the Block's own subject and words go instead: the email still goes.
 */
async function withTemplate(companyId: string, mail: Mail): Promise<Mail> {
  // Drawn at most once, and only when something asks for it.
  let drawing: Promise<FrozenSignature | null> | null = null;
  const signature = () => (drawing ??= signatureFor(companyId, mail));
  // The Block's own words, with {signature} as the signature's plain text.
  const plain: Mail = { ...mail, template: undefined, signature: undefined, text: asksForSignature(mail.text) ? insertSignatureText(mail.text, (await signature())?.text ?? null) : mail.text };
  if (!mail.template) return plain;
  try {
    const composed = await composeEmail(companyId, mail.template, signature);
    if (!composed) return plain;
    return {
      ...plain,
      subject: composed.subject || mail.subject,
      text: composed.text,
      html: composed.html,
      attachments: [...(mail.attachments ?? []), ...composed.pictures],
    };
  } catch (error) {
    console.error(`[mail] couldn't draw the ${mail.template.type} template for business ${companyId}; sending Grid's usual words`, error);
    return plain;
  }
}

/**
 * Whose signature the email carries (docs/templates-block.md "Signatures"),
 * drawn once, only when the template or the words ask for {signature}.
 */
async function signatureFor(companyId: string, mail: Mail): Promise<FrozenSignature | null> {
  try {
    return await freezeSignature(companyId, mail.signature ?? { userId: null });
  } catch (error) {
    console.error(`[mail] couldn't draw the signature for business ${companyId}; sending without it`, error);
    return null;
  }
}

export async function sendMail(original: Mail, sender: MailSender): Promise<void> {
  // Grid's own emails are never tracked or drawn from a business's template;
  // only a business's emails to clients (docs/business-email.md "Email tracking").
  if (sender === "server" && (original.track || original.template || original.signature)) original = { ...original, track: undefined, template: undefined, signature: undefined };
  if (sender !== "server") original = await withTemplate(sender.companyId, original);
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
    attachments: mail.attachments?.map((attachment) => ({ filename: attachment.filename, content: Buffer.from(attachment.content), contentType: attachment.contentType, cid: attachment.cid })),
  });
}
