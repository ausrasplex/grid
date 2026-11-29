// The quote document type (`quotes.quote`), registered in block.ts and
// loaded by the templates block when it draws a quote or opens the editor.

import { requireCompany, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import type { DocumentTypeParts } from "@grid/block-templates/types";
import type { QuoteSnapshot } from "../snapshot";
import { quoteElements } from "./elements";
import { quoteStarters } from "./starters";
import { QUOTE_PLACEHOLDERS, quoteValues, type QuoteDocData } from "./values";

function sampleSnapshot(): QuoteSnapshot {
  const lines = [
    { section: "Switchboard", description: "Supply and install new 24-pole switchboard with RCBOs", qty: 1, unit: "each", unitCents: 185000, amountCents: 185000, taxLabel: "GST", taxRate: 0.1, optional: false },
    { section: "Switchboard", description: "Labour: electrician", qty: 6, unit: "hr", unitCents: 9500, amountCents: 57000, taxLabel: "GST", taxRate: 0.1, optional: false },
    { section: "Lighting", description: "LED downlights, warm white, IC-4 rated", qty: 12, unit: "each", unitCents: 6500, amountCents: 78000, taxLabel: "GST", taxRate: 0.1, optional: false },
    { section: "Lighting", description: "Smoke alarms, hard-wired and interconnected", qty: 3, unit: "each", unitCents: 16000, amountCents: 48000, taxLabel: "GST", taxRate: 0.1, optional: false },
    { section: "Extras", description: "Add 6 downlights to the alfresco", qty: 6, unit: "each", unitCents: 6500, amountCents: 39000, taxLabel: "GST", taxRate: 0.1, optional: true },
  ];
  const subtotal = 368000;
  return {
    number: "Q-1001",
    revision: "A",
    title: "Switchboard upgrade and lighting",
    date: new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
    validUntil: new Date(Date.now() + 30 * 86_400_000).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
    client: { name: "Sam Lee", contactName: null, role: "Owner", businessName: null, email: "sam@example.com", phone: "0411 222 333", address: "4 High St, Northcote VIC 3070", abn: null },
    siteAddress: "12 Smith St, Brunswick VIC 3056",
    clientView: "ITEMISED",
    intro: "Thanks for having us out. As discussed, we'll replace the old switchboard and upgrade the lighting.",
    terms: "50% deposit to book. Balance on completion. Any extra work is quoted first.",
    lines,
    totals: { subtotalExCents: subtotal, taxCents: 36800, totalCents: 404800, optionsIncCents: 42900, taxByCode: [{ label: "GST", rate: 0.1, taxCents: 36800 }] },
    tax: { taxName: "GST", pricesIncludeTax: false, rounding: "LINE", currency: "AUD", locale: "en-AU", registrationLabel: "ABN", registrationNumber: "12 345 678 901", documentTitle: "Quote" },
    preparedBy: { name: "Jamie Spark", email: "jamie@example.com" },
    acceptOnline: true,
    // Only its name and placement are drawn; the preview never reads the file.
    termsFile: { docId: "", versionId: "", name: "Homeowner T&C", version: 1, fileId: "", sha256: "", pages: 2, placement: "END" },
  };
}

const parts: DocumentTypeParts<QuoteDocData> = {
  placeholders: QUOTE_PLACEHOLDERS,
  elements: quoteElements,
  starters: quoteStarters,
  sample: () => ({ snapshot: sampleSnapshot(), draft: false }),
  values: quoteValues,
  title: (data) => (data.snapshot.revision ? `${data.snapshot.tax.documentTitle} ${data.snapshot.number} Rev ${data.snapshot.revision}` : `${data.snapshot.tax.documentTitle} ${data.snapshot.number}`),
  watermark: (data) => (data.draft ? "DRAFT" : null),
  // A real quote for the editor's preview: its latest sent revision, or the draft as it stands.
  load: async (ctx: RequestContext, recordId: string) => {
    const { previewData } = await import("../service");
    return previewData(ctx, recordId);
  },
  // A template's T&C file and how it goes (docs/quotations-block.md "Terms & conditions files").
  settings: async (ctx: RequestContext) => (await import("../terms")).termsTemplateSettings(ctx),
  recent: async (ctx: RequestContext) => {
    const companyId = requireCompany(ctx);
    const quotes = await db.quote.findMany({ where: { companyId, deletedAt: null, uploadedFileId: null }, orderBy: { updatedAt: "desc" }, take: 12, select: { id: true, number: true, title: true } });
    return quotes.map((quote) => ({ id: quote.id, label: `${quote.number} · ${quote.title}` }));
  },
};

export default parts;
