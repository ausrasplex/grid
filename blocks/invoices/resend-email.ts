// Send again's words (docs/invoices-block.md §3c): a reminder when the
// invoice is overdue, else a copy. No database imports, so it's unit-tested.

import { formatMoney } from "@grid/block-quotes/money";
import { isOverdue, type InvoiceSnapshot } from "./maths.ts";
import { filesLinkEmailLines } from "./files-link-rules.ts";
import { invoiceEmailValues } from "./email-values.ts";

export interface SendAgainState {
  status: string;
  dueDate: Date | string | null;
  /** What's still to pay (total less payments so far). */
  owingCents: number;
  today?: Date;
}

const invoiceName = (snapshot: InvoiceSnapshot) => [snapshot.documentTitle.toLowerCase(), snapshot.number].filter(Boolean).join(" ");
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const dayText = (date: Date | string) => new Date(date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

/** Is this a reminder (overdue and owing), or just a copy? */
export function isReminder(state: SendAgainState) {
  return isOverdue(state.dueDate, state.status, state.today) && state.owingCents > 0;
}

/** What the email says unless the person changes it on the screen. */
export function sendAgainMessage(snapshot: InvoiceSnapshot, state: SendAgainState): string {
  const name = invoiceName(snapshot);
  if (isReminder(state)) {
    return `Just a reminder that ${name} for ${snapshot.title} was due on ${dayText(state.dueDate!)} and hasn't been paid in full yet. If you've already paid, thank you, and please ignore this email.`;
  }
  if (state.status === "PAID") return `Here's a copy of ${name} for ${snapshot.title}. It's paid in full: thank you.`;
  return `Here's ${name} for ${snapshot.title} again.`;
}

export function sendAgainEmail(snapshot: InvoiceSnapshot, state: SendAgainState & { paidCents: number; message: string | null; payLink: string | null; filesLink?: { url: string; count: number } | null }) {
  const money = (amount: number) => formatMoney(amount, snapshot.tax.currency, snapshot.tax.locale);
  const greeting = snapshot.client?.contactName || snapshot.client?.name || "there";
  const reminder = isReminder(state);
  const owing = state.owingCents > 0;
  const message = state.message || sendAgainMessage(snapshot, state);
  const lines = [
    `Hi ${greeting},`,
    "",
    message,
    "",
    `Total: ${money(snapshot.totals.totalCents)} incl. ${snapshot.tax.taxName}`,
    ...(state.paidCents > 0 && owing ? [`Paid so far: ${money(state.paidCents)}`, `Still to pay: ${money(state.owingCents)}`] : []),
    ...(state.dueDate && owing ? [`Due: ${dayText(state.dueDate)}${reminder ? " (overdue)" : ""}`] : []),
    ...(owing && state.payLink ? ["", "Pay online:", state.payLink] : []),
    ...(owing && snapshot.paymentDetails ? ["", "How to pay:", snapshot.paymentDetails] : []),
    "",
    `${capitalise(invoiceName(snapshot))} is attached.`,
    // The files link (§3d), when it has attachments and the link still works.
    ...(state.filesLink ? filesLinkEmailLines(state.filesLink.url, state.filesLink.count) : []),
    "",
    "Reply to this email with any questions.",
    "",
    snapshot.preparedBy.name,
  ];
  const subject = reminder
    ? `Reminder: ${capitalise(invoiceName(snapshot))} is overdue`
    : `${snapshot.documentTitle} ${snapshot.number ?? ""}: ${snapshot.title}`.replace("  ", " ");
  // The business's design (Settings › Email templates): a reminder or a copy. The words above are the fallback.
  const values = invoiceEmailValues(snapshot, {
    message,
    payLink: state.payLink,
    filesLink: state.filesLink,
    paidCents: state.paidCents,
    owingCents: state.owingCents,
    dueDate: state.dueDate && owing ? dayText(state.dueDate) : null,
    overdue: reminder,
  });
  return { subject, text: lines.join("\n"), template: { type: reminder ? "invoices.reminderEmail" : "invoices.copyEmail", values } };
}
