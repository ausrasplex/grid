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
  attachments?: { filename: string; content: Uint8Array; contentType?: string }[];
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
