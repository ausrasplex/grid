// The invoice document type (`invoices.invoice`), registered in block.ts and
// loaded by the templates block when it draws an invoice or opens the editor.

import { requireCompany, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import type { DocumentTypeParts } from "@grid/block-templates/types";
import type { InvoiceSnapshot } from "../maths";
import { invoiceElements } from "./elements";
import { invoiceStarters } from "./starters";
import { INVOICE_PLACEHOLDERS, invoiceValues, type InvoiceDocData } from "./values";

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

function sampleSnapshot(): InvoiceSnapshot {
  const lines = [
    { section: "Switchboard", description: "Supply and install new 24-pole switchboard with RCBOs", qty: 1, unit: "each", unitCents: 185000, amountCents: 185000, taxLabel: "GST", taxRate: 0.1 },
    { section: "Switchboard", description: "Labour: electrician", qty: 6, unit: "hr", unitCents: 9500, amountCents: 57000, taxLabel: "GST", taxRate: 0.1 },
    { section: "Lighting", description: "LED downlights, warm white, IC-4 rated", qty: 12, unit: "each", unitCents: 6500, amountCents: 78000, taxLabel: "GST", taxRate: 0.1 },
    { section: "Lighting", description: "Permit and inspection fee", qty: 1, unit: "each", unitCents: 12050, amountCents: 12050, taxLabel: "GST-free", taxRate: 0 },
  ];
  return {
    number: "INV-0007",
    title: "Switchboard upgrade and lighting",
    documentTitle: "Tax invoice",
    issueDate: day(0),
    dueDate: day(14),
    client: { name: "Sam Lee", contactName: null, businessName: null, email: "sam@example.com", phone: "0411 222 333", address: "4 High St, Northcote VIC 3070", abn: null },
    siteAddress: "12 Smith St, Brunswick VIC 3056",
    jobNumber: "J-1001",
    quoteNumbers: ["Q-1001"],
    lines,
    totals: { subtotalExCents: 332050, taxCents: 32000, totalCents: 364050, taxByCode: [{ label: "GST", rate: 0.1, taxCents: 32000 }, { label: "GST-free", rate: 0, taxCents: 0 }] },
    tax: { taxName: "GST", pricesIncludeTax: false, currency: "AUD", locale: "en-AU", registrationLabel: "ABN", registrationNumber: "12 345 678 901" },
    notes: "Thanks for choosing us. The new switchboard has a 5-year warranty.",
    paymentDetails: "Bank: Sparks Bank\nBSB: 063-000\nAccount: 1234 5678",
    footerNote: "Thanks for your business",
    preparedBy: { name: "Jamie Spark", email: "jamie@example.com" },
  };
}

const parts: DocumentTypeParts<InvoiceDocData> = {
  placeholders: INVOICE_PLACEHOLDERS,
  elements: invoiceElements,
  starters: invoiceStarters,
  sample: () => ({ snapshot: sampleSnapshot(), draft: false }),
  values: invoiceValues,
  title: (data) => (data.snapshot.number ? `${data.snapshot.documentTitle} ${data.snapshot.number}` : data.snapshot.documentTitle),
  watermark: (data) => (data.draft ? "DRAFT" : null),
  // A real invoice for the editor's preview: as approved, or the draft as it stands.
  load: async (ctx: RequestContext, recordId: string) => (await import("../service")).previewData(ctx, recordId),
  recent: async (ctx: RequestContext) => {
    const companyId = requireCompany(ctx);
    const invoices = await db.invoice.findMany({ where: { companyId }, orderBy: { updatedAt: "desc" }, take: 12, select: { id: true, number: true, title: true } });
    return invoices.map((invoice) => ({ id: invoice.id, label: `${invoice.number ?? "Draft"} · ${invoice.title}` }));
  },
};

export default parts;
