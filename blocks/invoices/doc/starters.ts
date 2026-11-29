// The invoice templates every business starts with. Standard invoice is the
// layout invoices had before templates; Waves shows off page art.

import { newArt } from "@grid/block-templates/art";
import { richFromText } from "@grid/block-templates/content";
import type { ElementNode, Starter, TemplateContent } from "@grid/block-templates/types";

type Draft = Omit<ElementNode, "style" | "options"> & { options?: ElementNode["options"]; style?: ElementNode["style"] };
const element = (id: string, type: string, options: ElementNode["options"] = {}, style: ElementNode["style"] = {}, children?: Draft[][]): Draft => ({ id, type, options, style, ...(children ? { children: children as ElementNode[][] } : {}) });

const box = { borderWidth: 0.75, borderColor: "#e5e7eb", borderRadius: 6, paddingTop: 8, paddingRight: 10, paddingBottom: 8, paddingLeft: 10, spaceBelow: 0 };

const page = (body: Draft[], overrides: Partial<TemplateContent["defaults"]> = {}, art: TemplateContent["page"]["art"] = []): TemplateContent => ({
  page: { size: "A4", orientation: "portrait", margins: "normal", background: "", art },
  defaults: { fontFamily: "theme", fontSize: "base", textColor: "", accentColor: "", contentWidth: "full", ...overrides },
  footer: { text: "", pageNumbers: true },
  body: body as ElementNode[],
});

const META = "Invoice no.: {invoice_number}\nDate: {invoice_date}\nDue: {invoice_due_date}\nJob no.: {invoice_job_number}";

export const invoiceStarters: Starter[] = [
  {
    key: "standard",
    name: "Standard invoice",
    description: "The classic Grid tax invoice: clear and itemised.",
    isDefault: true,
    content: page([
      element("header", "header", { meta: META }, { spaceBelow: 18 }),
      element("boxes", "columns", { count: "2", gap: 16 }, { spaceBelow: 0 }, [[element("billTo", "invoices.billTo", {}, box)], [element("job", "invoices.job", {}, box)]]),
      element("lines", "invoices.lineItems", {}, { spaceAbove: 16, spaceBelow: 0 }),
      element("totals", "invoices.totals", {}, { spaceBelow: 0 }),
      element("notes", "invoices.notes", {}, { spaceAbove: 12, spaceBelow: 0 }),
      element("pay", "invoices.howToPay", {}, { ...box, spaceAbove: 20 }),
      element("footerNote", "text", { content: richFromText("{invoice_footer_note}") }, { spaceAbove: 14, textColor: "theme:muted" }),
    ]),
  },
  {
    key: "homeowner",
    name: "Homeowner invoice",
    description: "Friendly, with the total in a band and how to pay up front. For houses and small jobs.",
    content: page([
      element("header", "header", { layout: "centred", logoSize: "large", meta: "{document_name} {invoice_number}\nDate: {invoice_date}" }, { spaceBelow: 18 }),
      element("hello", "heading", { text: "Thanks {client_first_name|there}!", level: "2" }, { spaceBelow: 6 }),
      element("job", "invoices.job", { label: "For" }, { ...box, backgroundColor: "theme:light", borderWidth: 0, spaceBelow: 0 }),
      element("lines", "invoices.lineItems", { heading: "What we did", columns: ["amount"], rows: "striped" }, { spaceAbove: 12, spaceBelow: 0 }),
      element("totals", "invoices.totals", { lines: ["tax"], highlight: "band", tableWidth: "100", totalLabel: "To pay by {invoice_due_date}" }, { spaceAbove: 8, spaceBelow: 0 }),
      element("pay", "invoices.howToPay", {}, { ...box, borderColor: "", borderWidth: 1.5, spaceAbove: 16 }),
      element("notes", "invoices.notes", {}, { spaceAbove: 12, spaceBelow: 0 }),
      element("billTo", "invoices.billTo", { label: "Billed to" }, { spaceAbove: 16, spaceBelow: 0 }),
    ]),
  },
  {
    key: "builder",
    name: "Builder invoice",
    description: "Formal, with both ABNs, job and quote numbers and a plain table. For builders and commercial work.",
    content: page(
      [
        element("header", "header", { layout: "logoRight", meta: `${META}\nQuote: {invoice_quote_numbers}` }, { spaceBelow: 14 }),
        element(
          "boxes",
          "columns",
          { count: "2", gap: 16 },
          { spaceBelow: 12 },
          [[element("billTo", "invoices.billTo", { label: "Invoice to" }, box)], [element("job", "invoices.job", { label: "Project", showNumbers: true }, box)]],
        ),
        element("lines", "invoices.lineItems", { heading: "Schedule", headerStyle: "plain", rows: "striped", descriptionWidth: "60" }, { spaceBelow: 0 }),
        element("totals", "invoices.totals", { tableWidth: "60" }, { spaceBelow: 0 }),
        element("notes", "invoices.notes", {}, { spaceAbove: 12, spaceBelow: 0 }),
        element("pay", "invoices.howToPay", { heading: "Payment" }, { ...box, spaceAbove: 16 }),
      ],
      { fontFamily: "sans", fontSize: "sm" },
    ),
  },
  {
    key: "waves",
    name: "Waves",
    description: "Modern, with waves across the top and bottom in your colour. Change them under Page › Page art.",
    content: page(
      [
        element("header", "header", { meta: META }, { spaceBelow: 18 }),
        element("boxes", "columns", { count: "2", gap: 16 }, { spaceBelow: 0 }, [[element("billTo", "invoices.billTo", {}, { ...box, backgroundColor: "theme:light", borderWidth: 0 })], [element("job", "invoices.job", {}, { ...box, backgroundColor: "theme:light", borderWidth: 0 })]]),
        element("lines", "invoices.lineItems", { rows: "striped" }, { spaceAbove: 16, spaceBelow: 0 }),
        element("totals", "invoices.totals", { highlight: "band" }, { spaceBelow: 0 }),
        element("notes", "invoices.notes", {}, { spaceAbove: 12, spaceBelow: 0 }),
        element("pay", "invoices.howToPay", {}, { ...box, spaceAbove: 20 }),
      ],
      {},
      [newArt("art-top", { kind: "waves", size: 30 }), newArt("art-bottom", { place: "bottom", size: 16, flip: "horizontal", opacity: 30 })],
    ),
  },
];
