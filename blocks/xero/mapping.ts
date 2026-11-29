// Turning Grid's invoices into Xero's, and Xero's answers back into Grid's
// words (docs/invoices-block.md §4–§5). Only node:crypto, so it's
// unit-tested directly.

import { createHmac, timingSafeEqual } from "node:crypto";

/** What Grid sends Xero for one invoice line. */
export interface LineToSend {
  description: string;
  qty: number;
  unitCents: number;
  taxCodeId: string | null;
  taxRate: number;
}

export interface InvoiceForXero {
  number: string | null;
  sendWith: "GRID" | "XERO" | "GRID_COPY_XERO";
  issueDate: string;
  dueDate: string | null;
  pricesIncludeTax: boolean;
  reference: string | null;
  lines: LineToSend[];
}

/** Xero's usual Australian tax rates: GST on Income, and GST Free Income. */
export const defaultTaxType = (rate: number) => (rate > 0 ? "OUTPUT" : "EXEMPTOUTPUT");

/**
 * The invoice as Xero's API wants it: approved (Xero won't take payments
 * against a draft), Grid's number on the copy (Send with Grid, with a copy
 * in Xero) so the client's payment reference matches, none for Send with
 * Xero so Xero numbers it.
 */
export function xeroInvoiceBody(invoice: InvoiceForXero, options: { contactId: string; accountCode: string; taxTypes: Record<string, string> }) {
  return {
    Type: "ACCREC",
    Contact: { ContactID: options.contactId },
    Date: invoice.issueDate,
    // Xero needs a due date on an approved invoice.
    DueDate: invoice.dueDate ?? invoice.issueDate,
    LineAmountTypes: invoice.pricesIncludeTax ? "Inclusive" : "Exclusive",
    ...(invoice.reference ? { Reference: invoice.reference } : {}),
    ...(invoice.sendWith === "GRID_COPY_XERO" && invoice.number ? { InvoiceNumber: invoice.number } : {}),
    Status: "AUTHORISED",
    LineItems: invoice.lines.map((line) => ({
      Description: line.description,
      Quantity: line.qty,
      UnitAmount: Math.round(line.unitCents) / 100,
      AccountCode: options.accountCode,
      TaxType: (line.taxCodeId ? options.taxTypes[line.taxCodeId] : undefined) || defaultTaxType(line.taxRate),
    })),
  };
}

/**
 * A date from Xero: "2026-11-30T00:00:00", or the older JSON form
 * "/Date(1764460800000+0000)/". As "YYYY-MM-DD" (Xero's dates are days).
 */
export function xeroDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const legacy = /^\/Date\((-?\d+)([+-]\d{4})?\)\/$/.exec(value);
  if (legacy) return new Date(Number(legacy[1])).toISOString().slice(0, 10);
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return iso ? iso[1]! : null;
}

export interface XeroInvoice {
  InvoiceID: string;
  InvoiceNumber?: string;
  Status?: string;
  AmountPaid?: number;
  AmountDue?: number;
  Total?: number;
  Payments?: { PaymentID: string; Date?: string; Amount?: number; Reference?: string | null; Status?: string }[];
}

/** What Grid keeps of Xero's invoice: its status, whether it's voided or paid in full, and its payments. */
export function stateFromXero(invoice: XeroInvoice) {
  const status = invoice.Status ?? "AUTHORISED";
  return {
    externalStatus: status,
    voided: status === "VOIDED" || status === "DELETED",
    paidInFull: status === "PAID",
    payments: (invoice.Payments ?? [])
      // A payment taken off in Xero is DELETED; only the ones standing count.
      .filter((payment) => payment.Status !== "DELETED" && payment.PaymentID)
      .map((payment) => ({
        externalId: payment.PaymentID,
        amountCents: Math.round((payment.Amount ?? 0) * 100),
        paidOn: xeroDay(payment.Date) ?? new Date().toISOString().slice(0, 10),
        reference: payment.Reference || null,
      })),
  };
}

/** A Xero `where` filter for a contact with exactly this name. */
export const contactNameFilter = (name: string) => `Name=="${name.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Xero's reason for saying no, in its own words, from an error body. */
export function xeroErrorMessage(body: unknown, status: number): string {
  const data = body as { Message?: string; Detail?: string; title?: string; detail?: string; Elements?: { ValidationErrors?: { Message?: string }[] }[] } | null;
  const validation = data?.Elements?.flatMap((element) => element.ValidationErrors ?? []).map((error) => error.Message).filter(Boolean) ?? [];
  if (validation.length) return validation.join(" ");
  return data?.Detail || data?.detail || data?.Message || data?.title || `Xero said no (${status})`;
}

/**
 * Is this webhook call really from Xero? Its signature is the HMAC-SHA256
 * of the exact bytes sent, with the webhook key, in base64.
 */
export function webhookSignatureMatches(raw: Uint8Array, signature: string | undefined, key: string): boolean {
  if (!signature || !key) return false;
  const expected = createHmac("sha256", key).update(raw).digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The middle part of a JWT, without checking it (Xero's own access token: we only read which sign-in it was). */
export function jwtClaims(token: string): Record<string, unknown> {
  const middle = token.split(".")[1];
  if (!middle) return {};
  try {
    return JSON.parse(Buffer.from(middle, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Groups of at most `size`, for asking Xero about many invoices at once. */
export function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}
