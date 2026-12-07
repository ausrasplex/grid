// The receipt email's words (docs/invoices-block.md §3a). No database
// imports, so it's unit-tested directly.

import { formatMoney } from "@grid/block-quotes/money";
import type { InvoiceSnapshot } from "./maths";
import { invoiceEmailValues } from "./email-values.ts";

export interface ReceiptEmailInput {
  /** "Receipt" (Settings › Invoicing). */
  title: string;
  paidCents: number;
  /** "3 Dec 2026": the day it was paid in full. */
  paidOn: string;
  /** Settings › Invoicing › Receipt message: said instead of the standard thank-you. */
  message: string | null;
}

export function receiptEmail(snapshot: InvoiceSnapshot, receipt: ReceiptEmailInput) {
  const money = (amount: number) => formatMoney(amount, snapshot.tax.currency, snapshot.tax.locale);
  const greeting = snapshot.client?.contactName || snapshot.client?.name || "there";
  const invoiceName = [snapshot.documentTitle.toLowerCase(), snapshot.number].filter(Boolean).join(" ");
  const message = receipt.message || `Thanks for your payment. ${capitalise(invoiceName)} for ${snapshot.title} is now paid in full.`;
  const lines = [
    `Hi ${greeting},`,
    "",
    message,
    "",
    `Paid: ${money(receipt.paidCents)} incl. ${snapshot.tax.taxName}`,
    `Paid on: ${receipt.paidOn}`,
    "",
    `Your ${receipt.title.toLowerCase()} is attached.`,
    "",
    "Reply to this email with any questions.",
    "",
    snapshot.preparedBy.name,
  ];
  const subject = [receipt.title, snapshot.number ? `for ${snapshot.number}` : null].filter(Boolean).join(" ") + `: ${snapshot.title}`;
  // The business's design (Settings › Email templates); the words above are the fallback.
  const values = {
    ...invoiceEmailValues(snapshot, { message, owingCents: 0 }),
    receipt_title: receipt.title,
    paid_amount: money(receipt.paidCents),
    paid_on: receipt.paidOn,
  };
  return { subject, text: lines.join("\n"), template: { type: "invoices.receiptEmail", values } };
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
