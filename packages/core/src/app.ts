// The running app's shared services, set once at startup by the app
// (apps/web/src/blocks.ts) so block code can reach the registry and
// event bus without importing the app.

import type { EventBus } from "./events.ts";
import type { BlockRegistry } from "./registry.ts";

/** An email Grid sends (quotes, sign-in links…). */
export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  /** `cid`: a picture shown inside the email (the logo), not a file to open. */
  attachments?: { filename: string; content: Uint8Array; contentType?: string; cid?: string }[];
  /**
   * The HTML version. Blocks leave it out: Grid makes it from `text` when
   * the email is tracked (docs/business-email.md "Email tracking").
   */
  html?: string;
  /**
   * An email to a client, tracked: Grid records when it's opened and when
   * its links are opened, and shows it on the record it's about (a quote,
   * an invoice). Only for business emails, never `"server"` ones.
   */
  track?: EmailTracking;
  /**
   * The business's own design for this email (docs/templates-block.md
   * "Email templates"): Grid draws the subject, the words and the HTML from
   * the business's template for `type`, filled with `values`. `subject` and
   * `text` above are kept as they are when there's no template, or it
   * couldn't be drawn. Only for business emails.
   */
  template?: EmailTemplateUse;
  /**
   * Whose signature `{signature}` shows (docs/templates-block.md
   * "Signatures"): the person it's from, and the design they picked for this
   * email when they have more than one. Left out, or `userId: null` (Grid
   * sending for the client: a signing code, a receipt with no sender): the
   * business's default design with the person's details left out. Only for
   * business emails.
   */
  signature?: MailSignature;
}

/** Whose signature an email carries. */
export interface MailSignature {
  userId: string | null;
  /** A design picked on the Send screen; ignored unless the person is allowed it. */
  designId?: string | null;
}

/** Which email template, and its placeholder values ("quotes.sentEmail", { quote_number: "Q-1040" }). */
export interface EmailTemplateUse {
  type: string;
  values: Record<string, unknown>;
}

/** What a tracked email is about (docs/business-email.md "Email tracking"). */
export interface EmailTracking {
  /** The Block the record belongs to, e.g. "quotes". */
  blockId: string;
  /** The record's id, e.g. the quote's. The email shows on its screen. */
  recordId: string;
  /** What kind of email, in plain words: "Quote", "Signing code", "Invoice". */
  kind: string;
  /** The job it's for, so it goes when the job is deleted. */
  projectId?: string | null;
  /** Who sent it (null when Grid sent it for the client, like a signing code). */
  sentById?: string | null;
}

/**
 * Who an email is from (business email & web address plan):
 * - `{ companyId }`: the business. Quotes, invoices, handover links, signing
 *   codes and alerts to its team. Goes through the business's own email
 *   server once it has one; until then the server's, as
 *   "<Business> via Grid" with replies going to the business.
 * - `"server"`: Grid itself. Sign-in links, password resets, and things that
 *   belong to the person rather than a business (Wallet reminders).
 */
export type MailSender = { companyId: string } | "server";

/**
 * Sending email, provided by the app. Blocks never set up SMTP themselves,
 * and always say who the email is from.
 */
export interface Mailer {
  /** False when there's no email server for this sender: emails would only be logged. */
  configured(sender?: MailSender): Promise<boolean>;
  send(mail: OutgoingMail, sender: MailSender): Promise<void>;
}

/**
 * Background work (pg-boss). A block lists its handlers in its manifest
 * (`jobs`); `send("plans.render", {...})` queues one. When scheduled jobs
 * are off in this container, the work runs straight away instead.
 */
export interface JobQueue {
  send(name: string, data: Record<string, unknown>): Promise<void>;
}

export interface AppServices {
  registry: BlockRegistry;
  events: EventBus;
  mail: Mailer;
  jobs: JobQueue;
}

let services: AppServices | null = null;

export function configureApp(appServices: AppServices): void {
  services = appServices;
}

export function app(): AppServices {
  if (!services) throw new Error("configureApp() hasn't been called yet");
  return services;
}
