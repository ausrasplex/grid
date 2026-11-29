// The quote templates every business starts with (docs/quotations-block.md
// §6a "Starter templates"). Quick quote is the layout quotes always had.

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

const META = "{document_name} no.: {quote_reference}\nDate: {quote_date}\nValid until: {quote_valid_until}";

export const quoteStarters: Starter[] = [
  {
    key: "quick",
    name: "Quick quote",
    description: "The classic Grid quote: clear and itemised.",
    isDefault: true,
    content: page([
      element("header", "header", { meta: META }, { spaceBelow: 18 }),
      element("boxes", "columns", { count: "2", gap: 16 }, { spaceBelow: 0 }, [[element("client", "quotes.preparedFor", {}, box)], [element("job", "quotes.job", {}, box)]]),
      element("intro", "quotes.intro", {}, { spaceAbove: 16, spaceBelow: 0 }),
      element("lines", "quotes.lineItems", {}, { spaceBelow: 0 }),
      element("extras", "quotes.options", {}, { spaceBelow: 0 }),
      element("totals", "quotes.totals", {}, { spaceBelow: 0 }),
      element("terms", "quotes.terms", {}, { spaceBelow: 0 }),
      element("termsFile", "quotes.termsFile", {}, { spaceAbove: 8, spaceBelow: 0 }),
      element("accept", "quotes.acceptance", {}, { ...box, spaceAbove: 20 }),
    ]),
  },
  {
    key: "homeowner",
    name: "Homeowner quote",
    description: "Friendly, with a scope list and a big total. For houses and small jobs.",
    content: page([
      element("header", "header", { layout: "centred", logoSize: "large", meta: "{document_name} {quote_reference}\nDate: {quote_date}" }, { spaceBelow: 18 }),
      element("hello", "heading", { text: "Hi {client_first_name|there},", level: "2" }, { spaceBelow: 6 }),
      element(
        "welcome",
        "text",
        { content: richFromText("Thanks for having us out to look at {quote_title}. Here's what we'll do and what it costs. Any questions, just get in touch: {company_phone|reply to this email}.") },
        { spaceBelow: 12 },
      ),
      element("intro", "quotes.intro", {}, { spaceBelow: 12 }),
      element("job", "quotes.job", { label: "Where" }, { ...box, backgroundColor: "theme:light", borderWidth: 0, spaceBelow: 0 }),
      element("lines", "quotes.lineItems", { heading: "What we'll do", view: "lump" }, { spaceBelow: 0 }),
      element("totals", "quotes.totals", { lines: ["tax"], highlight: "band", tableWidth: "100" }, { spaceAbove: 8, spaceBelow: 0 }),
      element("extras", "quotes.options", { heading: "You can also add", columns: ["amount"], groupBySection: false, rows: "striped" }, { spaceBelow: 0 }),
      element("terms", "quotes.terms", { heading: "The fine print" }, { spaceBelow: 0 }),
      element("termsFile", "quotes.termsFile", {}, { spaceAbove: 8, spaceBelow: 0 }),
      element("accept", "quotes.acceptance", { heading: "Happy to go ahead?" }, { ...box, borderColor: "", borderWidth: 1.5, spaceAbove: 20 }),
    ]),
  },
  {
    key: "builder",
    name: "Builder tender",
    description: "Formal and itemised by section, with signature lines. For builders and commercial work.",
    content: page(
      [
        element("header", "header", { layout: "logoRight", meta: `${META}\nPrepared by: {prepared_by_name}` }, { spaceBelow: 14 }),
        element("title", "heading", { text: "Tender: {quote_title}", level: "1" }, { spaceBelow: 10 }),
        element(
          "boxes",
          "columns",
          { count: "2", gap: 16 },
          { spaceBelow: 12 },
          [[element("client", "quotes.preparedFor", { label: "Submitted to" }, box)], [element("job", "quotes.job", { label: "Project" }, box)]],
        ),
        element(
          "letter",
          "text",
          { content: richFromText("We are pleased to submit our price for the works below, in line with the drawings and specifications provided. Prices are valid until {quote_valid_until}.") },
          { spaceBelow: 6 },
        ),
        element("intro", "quotes.intro", {}, { spaceBelow: 0 }),
        element("lines", "quotes.lineItems", { heading: "Schedule of prices", view: "itemised", headerStyle: "plain", rows: "striped", descriptionWidth: "60" }, { spaceBelow: 0 }),
        element("extras", "quotes.options", { heading: "Separable portions and options", headerStyle: "plain", rows: "striped", descriptionWidth: "60" }, { spaceBelow: 0 }),
        element("totals", "quotes.totals", { tableWidth: "60" }, { spaceBelow: 0 }),
        element("terms", "quotes.terms", { heading: "Inclusions, exclusions and terms" }, { spaceBelow: 0 }),
        element("termsFile", "quotes.termsFile", {}, { spaceAbove: 8, spaceBelow: 0 }),
        element("accept", "quotes.acceptance", { heading: "Acceptance" }, { ...box, spaceAbove: 20 }),
        element("sign", "signature", { people: "2", firstLabel: "For {client_business_name|the client}", secondLabel: "For {company_name}", lines: ["name", "position", "signature", "date"] }, { spaceAbove: 16 }),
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
        element("boxes", "columns", { count: "2", gap: 16 }, { spaceBelow: 0 }, [
          [element("client", "quotes.preparedFor", {}, { ...box, backgroundColor: "theme:light", borderWidth: 0 })],
          [element("job", "quotes.job", {}, { ...box, backgroundColor: "theme:light", borderWidth: 0 })],
        ]),
        element("intro", "quotes.intro", {}, { spaceAbove: 16, spaceBelow: 0 }),
        element("lines", "quotes.lineItems", { rows: "striped" }, { spaceBelow: 0 }),
        element("extras", "quotes.options", { rows: "striped" }, { spaceBelow: 0 }),
        element("totals", "quotes.totals", { highlight: "band" }, { spaceBelow: 0 }),
        element("terms", "quotes.terms", {}, { spaceBelow: 0 }),
        element("termsFile", "quotes.termsFile", {}, { spaceAbove: 8, spaceBelow: 0 }),
        element("accept", "quotes.acceptance", {}, { ...box, spaceAbove: 20 }),
      ],
      {},
      [newArt("art-top", { kind: "waves", size: 30 }), newArt("art-bottom", { place: "bottom", size: 16, flip: "horizontal", opacity: 30 })],
    ),
  },
];
