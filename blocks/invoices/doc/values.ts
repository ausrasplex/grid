// The invoice and receipt document types' placeholders and their values,
// worked out from the frozen snapshot (never live data), so an approved
// invoice always reads the same. No database imports: unit-tested directly.

import type { PlaceholderDef, PlaceholderValue, PlaceholderValues } from "@grid/block-templates/types";
import { formatMoney } from "@grid/block-quotes/money";
import type { InvoiceSnapshot, ReceiptDetails } from "../maths.ts";

/** What an invoice's template draws from. */
export interface InvoiceDocData {
  snapshot: InvoiceSnapshot;
  /** A draft preview: DRAFT across the page, "Draft" for the number. */
  draft: boolean;
}

/** What a receipt's template draws from: the paid invoice, and its payments. */
export interface ReceiptDocData {
  snapshot: InvoiceSnapshot;
  receipt: ReceiptDetails;
}

export const moneyFor = (snapshot: InvoiceSnapshot) => (cents: number) => formatMoney(cents, snapshot.tax.currency, snapshot.tax.locale);

/** Tax actually charged (codes above 0%), as the PDF's "Includes GST" line shows it. */
export const taxCharged = (snapshot: InvoiceSnapshot) => snapshot.totals.taxByCode.filter((code) => code.rate > 0).reduce((total, code) => total + code.taxCents, 0);

/** "29 Nov 2026" as a date filters can format, or as it is. */
function dateValue(text: string | null): PlaceholderValue {
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? text : { kind: "date", iso: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).toISOString() };
}

// Placeholders both share: the invoice, money, client, job and people.
const SHARED: PlaceholderDef[] = [
  { name: "invoice_number", group: "Invoice", description: "The invoice number (Draft before it's approved)", kind: "text", sample: "INV-0007" },
  { name: "invoice_title", group: "Invoice", description: "What the invoice is for", kind: "text", sample: "Switchboard upgrade" },
  { name: "invoice_date", group: "Invoice", description: "The day it was approved", kind: "date", sample: "20 Nov 2026" },
  { name: "invoice_due_date", group: "Invoice", description: "When it's due", kind: "date", sample: "4 Dec 2026" },
  { name: "invoice_job_number", group: "Invoice", description: "The job number", kind: "text", sample: "J-1042" },
  { name: "invoice_quote_numbers", group: "Invoice", description: "The accepted quotes it came from", kind: "text", sample: "Q-1001" },
  { name: "invoice_site_address", group: "Invoice", description: "Where the work was", kind: "text", sample: "12 Smith St, Brunswick VIC 3056" },
  { name: "invoice_notes", group: "Invoice", description: "The invoice's notes (on the PDF)", kind: "text", sample: "Thanks for choosing us." },
  { name: "invoice_payment_details", group: "Invoice", description: "How to pay (Settings › Invoicing)", kind: "text", sample: "BSB 063-000 · Account 1234 5678" },
  { name: "invoice_footer_note", group: "Invoice", description: "The note at the bottom (Settings › Invoicing)", kind: "text", sample: "Thanks for your business" },
  { name: "invoice_subtotal", group: "Money", description: "Subtotal before tax", kind: "money", sample: "$4,000.00" },
  { name: "invoice_tax_total", group: "Money", description: "Tax", kind: "money", sample: "$400.00" },
  { name: "invoice_total", group: "Money", description: "Total including tax", kind: "money", sample: "$4,400.00" },
  { name: "tax_name", group: "Money", description: "GST, VAT…", kind: "text", sample: "GST" },
  { name: "currency", group: "Money", description: "AUD", kind: "text", sample: "AUD" },
  { name: "client_name", group: "Client", description: "Who it's for", kind: "text", sample: "Sam Lee" },
  { name: "client_first_name", group: "Client", description: "Their first name", kind: "text", sample: "Sam" },
  { name: "client_contact_name", group: "Client", description: "The person to ask for", kind: "text", sample: "Sam Lee" },
  { name: "client_business_name", group: "Client", description: "Their business", kind: "text", sample: "Lee Builders" },
  { name: "client_email", group: "Client", description: "Their email", kind: "text", sample: "sam@leebuilders.com.au" },
  { name: "client_phone", group: "Client", description: "Their phone", kind: "text", sample: "0411 222 333" },
  { name: "client_address", group: "Client", description: "Their address", kind: "text", sample: "4 High St, Northcote VIC 3070" },
  { name: "client_abn", group: "Client", description: "Their ABN", kind: "text", sample: "98 765 432 109" },
  { name: "project_name", group: "Job", description: "The job (the invoice's title)", kind: "text", sample: "Switchboard upgrade" },
  { name: "project_address", group: "Job", description: "The job's address", kind: "text", sample: "12 Smith St, Brunswick VIC 3056" },
  { name: "prepared_by_name", group: "People", description: "Who approved it", kind: "text", sample: "Jamie Spark" },
  { name: "prepared_by_email", group: "People", description: "Their email", kind: "text", sample: "jamie@sparks.com.au" },
];

export const INVOICE_PLACEHOLDERS: PlaceholderDef[] = [
  { name: "document_title", group: "Invoice", description: "Tax invoice, or what Settings › Invoicing calls it", kind: "text", sample: "Tax invoice" },
  ...SHARED,
];

export const RECEIPT_PLACEHOLDERS: PlaceholderDef[] = [
  { name: "document_title", group: "Receipt", description: "Receipt, or what Settings › Invoicing › Receipts calls it", kind: "text", sample: "Receipt" },
  { name: "invoice_document_title", group: "Invoice", description: "Tax invoice, or what Settings › Invoicing calls it", kind: "text", sample: "Tax invoice" },
  { name: "receipt_paid_date", group: "Receipt", description: "The day it was paid in full (the last payment)", kind: "date", sample: "3 Dec 2026" },
  { name: "receipt_paid_total", group: "Receipt", description: "Everything paid", kind: "money", sample: "$4,400.00" },
  { name: "receipt_owing", group: "Receipt", description: "Still owing (normally $0.00)", kind: "money", sample: "$0.00" },
  { name: "receipt_payment_count", group: "Receipt", description: "How many payments", kind: "text", sample: "2" },
  ...SHARED,
];

function sharedValues(snapshot: InvoiceSnapshot, draft: boolean): PlaceholderValues {
  const tax = snapshot.tax;
  const money = (cents: number): PlaceholderValue => ({ kind: "money", cents, currency: tax.currency, locale: tax.locale });
  const client = snapshot.client;
  const contact = client?.contactName || client?.name || null;
  return {
    invoice_number: snapshot.number ?? (draft ? "Draft" : null),
    invoice_title: snapshot.title,
    invoice_date: dateValue(snapshot.issueDate),
    invoice_due_date: dateValue(snapshot.dueDate),
    invoice_job_number: snapshot.jobNumber,
    invoice_quote_numbers: snapshot.quoteNumbers.length ? snapshot.quoteNumbers.join(", ") : null,
    invoice_site_address: snapshot.siteAddress,
    invoice_notes: snapshot.notes,
    invoice_payment_details: snapshot.paymentDetails,
    invoice_footer_note: snapshot.footerNote,
    invoice_subtotal: money(snapshot.totals.subtotalExCents),
    invoice_tax_total: money(snapshot.totals.taxCents),
    invoice_total: money(snapshot.totals.totalCents),
    tax_name: tax.taxName,
    currency: tax.currency,
    client_name: client?.name ?? null,
    client_first_name: contact ? contact.split(/\s+/)[0]! : null,
    client_contact_name: contact,
    client_business_name: client?.businessName ?? null,
    client_email: client?.email ?? null,
    client_phone: client?.phone ?? null,
    client_address: client?.address ?? null,
    client_abn: client?.abn ?? null,
    project_name: snapshot.title,
    project_address: snapshot.siteAddress,
    prepared_by_name: snapshot.preparedBy.name,
    prepared_by_email: snapshot.preparedBy.email,
    // The business's number as the invoice was approved (Settings › Tax & currency's label).
    company_abn: tax.registrationNumber,
    company_registration_label: tax.registrationLabel,
    company_registration: tax.registrationNumber ? `${tax.registrationLabel} ${tax.registrationNumber}` : null,
  };
}

export function invoiceValues(data: InvoiceDocData): PlaceholderValues {
  return { ...sharedValues(data.snapshot, data.draft), document_title: data.snapshot.documentTitle };
}

export function receiptValues(data: ReceiptDocData): PlaceholderValues {
  const { snapshot, receipt } = data;
  const money = (cents: number): PlaceholderValue => ({ kind: "money", cents, currency: snapshot.tax.currency, locale: snapshot.tax.locale });
  return {
    ...sharedValues(snapshot, false),
    document_title: receipt.title,
    invoice_document_title: snapshot.documentTitle,
    receipt_paid_date: dateValue(receipt.paidOn),
    receipt_paid_total: money(receipt.paidCents),
    receipt_owing: money(Math.max(0, snapshot.totals.totalCents - receipt.paidCents)),
    receipt_payment_count: String(receipt.payments.length),
  };
}
