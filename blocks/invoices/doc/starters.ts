// The invoice and receipt templates every business starts with
// (docs/invoices-block.md §3b). "Standard" is the layout invoices always
// had, and the default; "Simple" is a friendlier one-total version.

import { richFromText } from "@grid/block-templates/content";
import type { ElementNode, Starter, TemplateContent } from "@grid/block-templates/types";

type Draft = Omit<ElementNode, "style" | "options"> & { options?: ElementNode["options"]; style?: ElementNode["style"] };
const element = (id: string, type: string, options: ElementNode["options"] = {}, style: ElementNode["style"] = {}, children?: Draft[][], showWhen?: string): Draft => ({
  id,
  type,
  options,
  style,
  ...(children ? { children: children as ElementNode[][] } : {}),
  ...(showWhen ? { showWhen } : {}),
});

const box = { borderWidth: 0.75, borderColor: "#e5e7eb", borderRadius: 6, paddingTop: 8, paddingRight: 10, paddingBottom: 8, paddingLeft: 10, spaceBelow: 0 };
const smallMuted = { textColor: "theme:muted", fontSize: "sm" };

const page = (body: Draft[]): TemplateContent => ({
  page: { size: "A4", orientation: "portrait", margins: "normal", background: "" },
  defaults: { fontFamily: "theme", fontSize: "base", textColor: "", accentColor: "", contentWidth: "full" },
  footer: { text: "", pageNumbers: true },
  body: body as ElementNode[],
});

/** The bottom note from Settings › Invoicing, only when there is one. */
const footerNote = () => element("footerNote", "text", { content: richFromText("{invoice_footer_note}") }, { ...smallMuted, spaceAbove: 16 }, undefined, "invoice_footer_note");

const INVOICE_META = "Invoice no.: {invoice_number}\nDate: {invoice_date}\nDue: {invoice_due_date}\nJob no.: {invoice_job_number}\nQuote: {invoice_quote_numbers}";

export const invoiceStarters: Starter[] = [
  {
    key: "standard",
    name: "Standard invoice",
    description: "The classic Grid tax invoice: itemised, with How to pay.",
    isDefault: true,
    content: page([
      element("header", "header", { meta: INVOICE_META }, { spaceBelow: 18 }),
      element("boxes", "columns", { count: "2", gap: 16 }, { spaceBelow: 0 }, [[element("client", "invoices.billTo", {}, box)], [element("job", "invoices.job", {}, box)]]),
      element("lines", "invoices.lineItems", {}, { spaceBelow: 0 }),
      element("totals", "invoices.totals", {}, { spaceBelow: 0 }),
      element("notes", "invoices.notes", {}, { spaceBelow: 0 }),
      element("pay", "invoices.howToPay", {}, { ...box, spaceAbove: 20 }),
      footerNote(),
    ]),
  },
  {
    key: "simple",
    name: "Simple invoice",
    description: "Friendly, with a short list of the work and one big total. For houses and small jobs.",
    content: page([
      element("header", "header", { layout: "centred", logoSize: "large", meta: "No.: {invoice_number}\nDate: {invoice_date}\nDue: {invoice_due_date}" }, { spaceBelow: 18 }),
      element("hello", "heading", { text: "Hi {client_first_name|there},", level: "2" }, { spaceBelow: 6 }),
      element("welcome", "text", { content: richFromText("Thanks for having us. Here's the invoice for {invoice_title}, due by {invoice_due_date}.") }, { spaceBelow: 12 }),
      element("job", "invoices.job", { label: "Where" }, { ...box, backgroundColor: "theme:light", borderWidth: 0, spaceBelow: 0 }),
      element("lines", "invoices.lineItems", { heading: "What we did", columns: ["amount"], groupBySection: false, rows: "striped" }, { spaceBelow: 0 }),
      element("totals", "invoices.totals", { lines: ["tax"], taxBreakdown: false, highlight: "band", tableWidth: "100" }, { spaceAbove: 8, spaceBelow: 0 }),
      element("notes", "invoices.notes", {}, { spaceBelow: 0 }),
      element("pay", "invoices.howToPay", {}, { ...box, borderColor: "", borderWidth: 1.5, spaceAbove: 20 }),
      footerNote(),
    ]),
  },
];

const RECEIPT_META = "For invoice: {invoice_number}\nPaid: {receipt_paid_date}\nInvoice date: {invoice_date}\nJob no.: {invoice_job_number}";

export const receiptStarters: Starter[] = [
  {
    key: "standard",
    name: "Standard receipt",
    description: "Every payment, the invoice's total and GST, and nothing owing.",
    isDefault: true,
    content: page([
      element("header", "header", { meta: RECEIPT_META }, { spaceBelow: 18 }),
      element(
        "boxes",
        "columns",
        { count: "2", gap: 16 },
        { spaceBelow: 0 },
        [[element("client", "invoices.billTo", { label: "Received from", showEmail: false, showPhone: false }, box)], [element("job", "invoices.job", {}, box)]],
      ),
      element("payments", "invoices.payments", {}, { spaceBelow: 0 }),
      element("totals", "invoices.paidTotals", {}, { spaceBelow: 0 }),
      element("thanks", "text", { content: richFromText("Thank you. Invoice {invoice_number} is paid in full.") }, { fontSize: "sm", spaceAbove: 20, spaceBelow: 0 }),
      footerNote(),
    ]),
  },
  {
    key: "short",
    name: "Short receipt",
    description: "A thank-you and the amount paid, on one short page.",
    content: page([
      element("header", "header", { layout: "centred", logoSize: "large", meta: "For invoice {invoice_number}\nPaid {receipt_paid_date}" }, { spaceBelow: 18 }),
      element("hello", "heading", { text: "Thanks, {client_first_name|there}!", level: "2" }, { align: "center", spaceBelow: 6 }),
      element("welcome", "text", { content: richFromText("We've received your payment for {invoice_title}. Invoice {invoice_number} is paid in full.") }, { align: "center", spaceBelow: 12 }),
      element("totals", "invoices.paidTotals", { lines: ["tax"], last: "paid", highlight: "band", tableWidth: "100" }, { spaceBelow: 0 }),
      footerNote(),
    ]),
  },
];
