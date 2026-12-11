// The report templates every business starts with (docs/reports-block.md
// "The PDF"). Each starts with Grid's Document header: the business's logo,
// name and contact details, with the report's number, date and who made it.
// "Defect report" is the default.

import type { ElementNode, Starter, TemplateContent } from "@grid/block-templates/types";

type Draft = Omit<ElementNode, "style" | "options"> & { options?: ElementNode["options"]; style?: ElementNode["style"] };
const element = (id: string, type: string, options: ElementNode["options"] = {}, style: ElementNode["style"] = {}): Draft => ({ id, type, options, style });

const page = (body: Draft[]): TemplateContent => ({
  page: { size: "A4", orientation: "portrait", margins: "normal", background: "" },
  defaults: { fontFamily: "theme", fontSize: "base", textColor: "", accentColor: "", contentWidth: "full" },
  footer: { text: "", pageNumbers: true },
  body: body as ElementNode[],
});

/** The report heading: the business's details on one side, the report's on the other. Empty lines drop out. */
const REPORT_META = "Report no.: {report_number}\nRevision: {report_revision}\nDate: {report_date}\nPrepared by: {prepared_by_name}\nLicence: {prepared_by_licence}";
const heading = (title: string) => element("header", "header", { title, meta: REPORT_META }, { spaceBelow: 14 });
const reportTitle = () => element("title", "heading", { text: "{report_title}", level: "2" }, { spaceBelow: 10 });

export const reportStarters: Starter[] = [
  {
    key: "defect",
    name: "Defect report",
    description: "Sections, Standards, then each item with big photos, kept together on the page.",
    isDefault: true,
    content: page([
      heading("Defect report"),
      reportTitle(),
      element("details", "reports.details", {}, { spaceBelow: 14 }),
      element("sections", "reports.sections", {}, { spaceBelow: 6 }),
      element("standards", "reports.standards", {}, { spaceBelow: 14 }),
      element("items", "reports.items", { layout: "compact", photosPerRow: "2", photoSize: "large" }, { spaceBelow: 0 }),
    ]),
  },
  {
    key: "inspection",
    name: "Inspection report",
    description: "Sections and Standards, a summary table of the items, then the items in full.",
    content: page([
      heading("Inspection report"),
      reportTitle(),
      element("details", "reports.details", {}, { spaceBelow: 14 }),
      element("sections", "reports.sections", {}, { spaceBelow: 6 }),
      element("standards", "reports.standards", {}, { spaceBelow: 14 }),
      element("summary", "reports.itemTable", {}, { spaceBelow: 0 }),
      element("break", "pageBreak", {}, {}),
      element("items", "reports.items", { layout: "flow", photosPerRow: "3", photoSize: "medium" }, { spaceBelow: 0 }),
    ]),
  },
  {
    key: "photo",
    name: "Photo report",
    description: "Mostly photos: each item's title and severity with its photos, two to a row.",
    content: page([
      heading("Photo report"),
      reportTitle(),
      element("details", "reports.details", { showClient: false }, { spaceBelow: 14 }),
      element("items", "reports.items", { heading: "", layout: "compact", photosPerRow: "2", photoSize: "large", showStandards: false, showNotes: false }, { spaceBelow: 0 }),
    ]),
  },
];
