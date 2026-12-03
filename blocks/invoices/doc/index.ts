// The invoice (`invoices.invoice`) and receipt (`invoices.receipt`) document
// types, registered in block.ts and loaded by the templates Block when it
// draws one or opens the editor (docs/invoices-block.md §3b).

import { requireCompany, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import type { DocumentTypeParts } from "@grid/block-templates/types";
import type { InvoiceSnapshot, ReceiptDetails } from "../maths";
import { invoiceElements, receiptElements } from "./elements";
import { invoiceStarters, receiptStarters } from "./starters";
import { INVOICE_PLACEHOLDERS, RECEIPT_PLACEHOLDERS, invoiceValues, receiptValues, type InvoiceDocData, type ReceiptDocData } from "./values";

const shortDay = (date: Date) => date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

function sampleSnapshot(): InvoiceSnapshot {
  const line = (section: string, description: string, qty: number, unit: string, unitCents: number) => ({ section, description, qty, unit, unitCents, amountCents: Math.round(qty * unitCents), taxLabel: "GST", taxRate: 0.1 });
  return {
    number: "INV-0007",
    title: "Switchboard upgrade and lighting",
    documentTitle: "Tax invoice",
    issueDate: shortDay(new Date(Date.now() - 14 * 86_400_000)),
    dueDate: shortDay(new Date()),
    client: { name: "Sam Lee", contactName: null, businessName: null, email: "sam@example.com", phone: "0411 222 333", address: "4 High St, Northcote VIC 3070", abn: null },
    siteAddress: "12 Smith St, Brunswick VIC 3056",
    jobNumber: "J-1042",
    quoteNumbers: ["Q-1001"],
    lines: [
      line("Switchboard", "Supply and install new 24-pole switchboard with RCBOs", 1, "each", 185000),
      line("Switchboard", "Labour: electrician", 6, "hr", 9500),
      line("Lighting", "LED downlights, warm white, IC-4 rated", 12, "each", 6500),
      line("Lighting", "Smoke alarms, hard-wired and interconnected", 3, "each", 16000),
    ],
    totals: { subtotalExCents: 368000, taxCents: 36800, totalCents: 404800, taxByCode: [{ label: "GST", rate: 0.1, taxCents: 36800 }] },
    tax: { taxName: "GST", pricesIncludeTax: false, currency: "AUD", locale: "en-AU", registrationLabel: "ABN", registrationNumber: "12 345 678 901" },
    notes: "Certificate of Electrical Safety emailed separately.",
    paymentDetails: "Bank transfer to Sparks Electrical\nBSB 063-000 · Account 1234 5678",
    footerNote: "Thanks for your business",
    preparedBy: { name: "Jamie Spark", email: "jamie@example.com" },
  };
}

function sampleReceipt(): ReceiptDetails {
  return {
    title: "Receipt",
    paidOn: shortDay(new Date()),
    paidCents: 404800,
    payments: [
      { paidOn: shortDay(new Date(Date.now() - 7 * 86_400_000)), method: "Bank transfer", reference: "INV-0007", amountCents: 200000 },
      { paidOn: shortDay(new Date()), method: "Card", reference: null, amountCents: 204800 },
    ],
  };
}

export const invoiceParts: DocumentTypeParts<InvoiceDocData> = {
  placeholders: INVOICE_PLACEHOLDERS,
  elements: invoiceElements,
  starters: invoiceStarters,
  sample: () => ({ snapshot: sampleSnapshot(), draft: false }),
  values: invoiceValues,
  title: (data) => [data.snapshot.documentTitle, data.snapshot.number ?? (data.draft ? "draft" : null)].filter(Boolean).join(" "),
  watermark: (data) => (data.draft ? "DRAFT" : null),
  // A real invoice for the editor's preview: as approved, or the draft as it stands.
  load: async (ctx: RequestContext, recordId: string) => (await import("../service")).invoicePreviewData(ctx, recordId),
  recent: async (ctx: RequestContext) => {
    const companyId = requireCompany(ctx);
    const invoices = await db.invoice.findMany({ where: { companyId, deletedAt: null }, orderBy: { updatedAt: "desc" }, take: 12, select: { id: true, number: true, title: true } });
    return invoices.map((invoice) => ({ id: invoice.id, label: `${invoice.number ?? "Draft"} · ${invoice.title}` }));
  },
};

export const receiptParts: DocumentTypeParts<ReceiptDocData> = {
  placeholders: RECEIPT_PLACEHOLDERS,
  elements: receiptElements,
  starters: receiptStarters,
  sample: () => ({ snapshot: sampleSnapshot(), receipt: sampleReceipt() }),
  values: receiptValues,
  title: (data) => [data.receipt.title, data.snapshot.number ? `for ${data.snapshot.number}` : null].filter(Boolean).join(" "),
  watermark: () => "PAID",
  // A paid invoice's receipt for the editor's preview.
  load: async (ctx: RequestContext, recordId: string) => (await import("../receipts")).receiptPreviewData(ctx, recordId),
  recent: async (ctx: RequestContext) => {
    const companyId = requireCompany(ctx);
    const invoices = await db.invoice.findMany({ where: { companyId, deletedAt: null, status: "PAID" }, orderBy: { updatedAt: "desc" }, take: 12, select: { id: true, number: true, title: true } });
    return invoices.map((invoice) => ({ id: invoice.id, label: `${invoice.number ?? "Invoice"} · ${invoice.title}` }));
  },
};
