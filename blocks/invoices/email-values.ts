// The placeholder values every invoice email passes to its template
// (docs/templates-block.md "Email templates"). No database imports, so the
// email words that use it stay unit-tested.

import { formatMoney } from "@grid/block-quotes/money";
import type { InvoiceSnapshot } from "./maths.ts";

const firstWord = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

export interface InvoiceEmailExtras {
  /** What was typed when sending, else Grid's usual words. */
  message: string;
  payLink?: string | null;
  filesLink?: { url: string; count: number } | null;
  paidCents?: number;
  owingCents?: number;
  /** "3 Dec 2026", when it's different to the snapshot's (Send again works it out again). */
  dueDate?: string | null;
  overdue?: boolean;
}

export function invoiceEmailValues(snapshot: InvoiceSnapshot, extras: InvoiceEmailExtras): Record<string, string | null> {
  const money = (amount: number) => formatMoney(amount, snapshot.tax.currency, snapshot.tax.locale);
  const owing = extras.owingCents ?? snapshot.totals.totalCents;
  const partPaid = (extras.paidCents ?? 0) > 0 && owing > 0;
  return {
    client_name: snapshot.client?.name ?? null,
    client_first_name: firstWord(snapshot.client?.contactName) ?? snapshot.client?.name ?? null,
    message: extras.message,
    sender_name: snapshot.preparedBy.name || null,
    sender_email: snapshot.preparedBy.email || null,
    document_title: snapshot.documentTitle,
    invoice_number: snapshot.number,
    invoice_title: snapshot.title,
    invoice_total: money(snapshot.totals.totalCents),
    tax_name: snapshot.tax.taxName,
    due_date: owing > 0 ? (extras.dueDate !== undefined ? extras.dueDate : snapshot.dueDate) : null,
    overdue: extras.overdue ? "overdue" : null,
    paid_so_far: partPaid ? money(extras.paidCents!) : null,
    still_to_pay: partPaid ? money(owing) : null,
    pay_link: owing > 0 ? (extras.payLink ?? null) : null,
    payment_details: owing > 0 ? snapshot.paymentDetails : null,
    files_link: extras.filesLink?.url ?? null,
    files_count: extras.filesLink ? String(extras.filesLink.count) : null,
  };
}
