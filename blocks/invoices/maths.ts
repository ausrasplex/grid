// Invoice maths and what an approved invoice looks like, frozen. No imports
// beyond the quote maths, so it's unit-tested directly and runs the same
// in the browser for the editor's live totals.

import { calculate, type Totals } from "@grid/block-quotes/money";

export interface MathLine {
  qty: number;
  unitCents: number;
  taxLabel: string;
  /** 0.1 for 10%. */
  taxRate: number;
}

/** Totals for an invoice's lines. Tax is worked out per line, the way quotes do it by default. */
export function invoiceTotals(lines: MathLine[], pricesIncludeTax: boolean, rounding: "LINE" | "TOTAL" = "LINE"): Totals {
  const codes = new Map<string, { id: string; label: string; rate: number }>();
  const mathLines = lines.map((line) => {
    const id = `${line.taxLabel}|${line.taxRate}`;
    if (!codes.has(id)) codes.set(id, { id, label: line.taxLabel, rate: line.taxRate });
    return { qty: line.qty, unitCents: line.unitCents, taxCodeId: id };
  });
  return calculate(mathLines, { pricesIncludeTax, rounding, codes: [...codes.values()] });
}

/** Paid, part paid or still owing, from the total and what's been paid. */
export function paymentStatus(totalCents: number, paidCents: number): "SENT" | "PART_PAID" | "PAID" {
  if (paidCents <= 0) return "SENT";
  return paidCents >= totalCents ? "PAID" : "PART_PAID";
}

/** "INV-0007": the prefix and the number, padded to 4 digits. */
export const formatNumber = (prefix: string, number: number) => `${prefix}${String(number).padStart(4, "0")}`;

/** A date as "YYYY-MM-DD" in the server's time zone (Xero and the date fields want this). */
export function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Due before today (the due date itself still counts as on time). */
export function isOverdue(dueDate: Date | string | null, status: string, today = new Date()): boolean {
  if (!dueDate || (status !== "SENT" && status !== "PART_PAID")) return false;
  return isoDay(new Date(dueDate)) < isoDay(today);
}

/** Everything an approved invoice's PDF shows (Invoice.snapshot). Changing settings later never changes it. */
export interface InvoiceSnapshot {
  number: string | null;
  title: string;
  documentTitle: string;
  issueDate: string;
  dueDate: string | null;
  client: {
    name: string;
    contactName: string | null;
    businessName?: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    abn: string | null;
  } | null;
  siteAddress: string | null;
  jobNumber: string | null;
  quoteNumbers: string[];
  lines: { section: string | null; description: string; qty: number; unit: string; unitCents: number; amountCents: number; taxLabel: string; taxRate: number; /** "As per AS/NZS 3000:2018 Cl 3.7.2" (docs/standards-block.md). */ standards?: string[] }[];
  totals: { subtotalExCents: number; taxCents: number; totalCents: number; taxByCode: { label: string; rate: number; taxCents: number }[] };
  tax: { taxName: string; pricesIncludeTax: boolean; currency: string; locale: string; registrationLabel: string; registrationNumber: string | null };
  notes: string | null;
  paymentDetails: string | null;
  footerNote: string | null;
  /** `id` since Dec 2026 (whose signature goes on it). */
  preparedBy: { id?: string; name: string; email: string };
  /**
   * The approver's signature as it was at Approve (docs/templates-block.md
   * "Signatures"), so {signature} on the invoice and its receipt never
   * changes. Missing before Dec 2026, and on drafts (drawn now).
   */
  signature?: import("@grid/block-templates/signature-rules").FrozenSignature | null;
  /**
   * The Settings › Document templates version it's drawn with (the business's
   * default Invoice template when it was approved). Invoices approved before
   * templates have none and keep the built-in layout (document.tsx).
   */
  templateVersionId?: string | null;
}

/** What a receipt shows beyond the invoice's own snapshot: what was paid, and when. */
export interface ReceiptDetails {
  /** "Receipt" (Settings › Invoicing). */
  title: string;
  /** "3 Dec 2026": the day it was paid in full (the last payment's day). */
  paidOn: string;
  paidCents: number;
  payments: { paidOn: string; method: string | null; reference: string | null; amountCents: number }[];
}

/**
 * A payment split into ex tax and tax, in the same proportion as its
 * invoice's total: $1,100 paid on a $2,200 invoice with $200 GST is $1,000
 * and $100. The two parts always add up to the payment.
 */
export function splitPayment(paymentCents: number, totals: { subtotalExCents: number; totalCents: number } | null | undefined): { exTaxCents: number; taxCents: number } {
  if (!totals || totals.totalCents <= 0) return { exTaxCents: paymentCents, taxCents: 0 };
  const exTaxCents = Math.round((paymentCents * totals.subtotalExCents) / totals.totalCents);
  return { exTaxCents, taxCents: paymentCents - exTaxCents };
}
