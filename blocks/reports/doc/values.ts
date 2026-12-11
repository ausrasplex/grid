// The report's document type (`reports.report`, docs/reports-block.md "The
// PDF"): what its template draws from, its placeholders and their values.
// Everything comes from the data handed over (a sent version's frozen
// snapshot, or the draft as it is now), never live lookups. No database
// imports: unit-tested directly.

import type { PlaceholderDef, PlaceholderValues } from "@grid/block-templates/types";

export interface ReportStandardLine {
  /** "AS/NZS 3000:2018" */
  name: string;
  bookTitle: string | null;
  clause: string | null;
  clauseHeading: string | null;
  note: string | null;
}

export interface ReportDocPhoto {
  /** A data: URL (the PDF loads nothing from outside); null when the photo couldn't be read. */
  src: string | null;
  /** The photo's StoredFile, so a sent version can be drawn again. */
  fileId: string;
  caption: string | null;
  /** "11 Dec 2026" */
  date: string;
  tag: "NONE" | "BEFORE" | "AFTER";
}

export interface ReportDocItem {
  /** 1, 2, 3… */
  number: number;
  title: string;
  severity: { name: string; colour: string } | null;
  /** "Level 2 · Kitchen" */
  location: string | null;
  notes: string | null;
  standards: ReportStandardLine[];
  photos: ReportDocPhoto[];
}

/** What a report's template draws from. A sent version keeps this as its snapshot. */
export interface ReportDocData {
  /** "R-1001" */
  number: string;
  /** "A" once sent; the next letter for a draft that was sent before; null for a first draft. */
  revision: string | null;
  title: string;
  /** "11 Dec 2026" */
  date: string;
  /** DRAFT across the page: a preview before it's sent. */
  draft: boolean;
  preparedBy: { name: string; email: string | null; licence: string | null };
  job: { name: string; number: string | null; siteAddress: string | null };
  client: { name: string; businessName: string | null; email: string | null; phone: string | null; address: string | null } | null;
  sections: { title: string; body: string }[];
  standards: ReportStandardLine[];
  items: ReportDocItem[];
}

/** Severity colours on paper: the theme's colours don't exist in a PDF, so fixed ones that print well. */
export const SEVERITY_PRINT: Record<string, string> = {
  RED: "#dc2626",
  AMBER: "#ea580c",
  YELLOW: "#ca8a04",
  BLUE: "#2563eb",
  GREEN: "#16a34a",
  GREY: "#6b7280",
};

/** "3.7.2" → "Cl 3.7.2"; "Table 3.1" stays as typed. */
const clauseText = (clause: string | null) => (clause?.trim() ? (/^\d/.test(clause.trim()) ? `Cl ${clause.trim()}` : clause.trim()) : null);

/** One line for a Standard: "AS/NZS 3000:2018 Cl 3.7.2 – Connections". */
export function standardLineText(line: ReportStandardLine): string {
  const main = [line.name, clauseText(line.clause)].filter(Boolean).join(" ");
  return line.clauseHeading?.trim() ? `${main} – ${line.clauseHeading.trim()}` : main;
}

export const REPORT_PLACEHOLDERS: PlaceholderDef[] = [
  { name: "document_title", group: "Report", description: "What the document is called", kind: "text", sample: "Report" },
  { name: "report_number", group: "Report", description: "The report number", kind: "text", sample: "R-1001" },
  { name: "report_revision", group: "Report", description: "Rev A, Rev B… (empty before it's sent)", kind: "text", sample: "Rev A" },
  { name: "report_title", group: "Report", description: "The report's title", kind: "text", sample: "Electrical defect report – Unit 4" },
  { name: "report_date", group: "Report", description: "The day of the inspection", kind: "date", sample: "11 Dec 2026" },
  { name: "report_item_count", group: "Report", description: "How many items", kind: "text", sample: "3" },
  { name: "report_standards", group: "Report", description: "The Standards for the whole report, one per line", kind: "text", sample: "AS/NZS 3000:2018" },
  { name: "prepared_by_name", group: "People", description: "Who made the report", kind: "text", sample: "Jamie Spark" },
  { name: "prepared_by_email", group: "People", description: "Their email", kind: "text", sample: "jamie@sparks.com.au" },
  { name: "prepared_by_licence", group: "People", description: "Their licence number (from their Wallet)", kind: "text", sample: "A123456" },
  { name: "project_name", group: "Job", description: "The job", kind: "text", sample: "Unit 4 inspection" },
  { name: "project_number", group: "Job", description: "The job number", kind: "text", sample: "J-1042" },
  { name: "project_address", group: "Job", description: "The job's address", kind: "text", sample: "12 Smith St, Brunswick VIC 3056" },
  { name: "client_name", group: "Client", description: "Who it's for", kind: "text", sample: "Sam Lee" },
  { name: "client_first_name", group: "Client", description: "Their first name", kind: "text", sample: "Sam" },
  { name: "client_business_name", group: "Client", description: "Their business", kind: "text", sample: "Lee Property Group" },
  { name: "client_email", group: "Client", description: "Their email", kind: "text", sample: "sam@leeproperty.com.au" },
  { name: "client_phone", group: "Client", description: "Their phone", kind: "text", sample: "0411 222 333" },
  { name: "client_address", group: "Client", description: "Their address", kind: "text", sample: "4 High St, Northcote VIC 3070" },
];

/** "11 Dec 2026" as a date filters can format, or as it is. */
function dateValue(text: string) {
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? text : { kind: "date" as const, iso: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).toISOString() };
}

export function reportValues(data: ReportDocData): PlaceholderValues {
  return {
    document_title: "Report",
    report_number: data.number,
    report_revision: data.revision && !data.draft ? `Rev ${data.revision}` : null,
    report_title: data.title,
    report_date: dateValue(data.date),
    report_item_count: String(data.items.length),
    report_standards: data.standards.length ? data.standards.map(standardLineText).join("\n") : null,
    prepared_by_name: data.preparedBy.name,
    prepared_by_email: data.preparedBy.email,
    prepared_by_licence: data.preparedBy.licence,
    project_name: data.job.name,
    project_number: data.job.number,
    project_address: data.job.siteAddress,
    client_name: data.client?.name ?? null,
    client_first_name: data.client?.name?.split(/\s+/)[0] ?? null,
    client_business_name: data.client?.businessName ?? null,
    client_email: data.client?.email ?? null,
    client_phone: data.client?.phone ?? null,
    client_address: data.client?.address ?? null,
  };
}

/**
 * The editor's preview when no real report is picked. Photos are plain grey
 * blocks. No Standards: they only come with a Standards Block (decided 11 Dec 2026).
 */
export function sampleReport(): ReportDocData {
  const grey = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#d1d5db"/></svg>').toString("base64");
  const photo = (caption: string): ReportDocPhoto => ({ src: grey, fileId: "sample", caption, date: "11 Dec 2026", tag: "NONE" });
  return {
    number: "R-1001",
    revision: "A",
    title: "Electrical defect report – Unit 4",
    date: "11 Dec 2026",
    draft: false,
    preparedBy: { name: "Jamie Spark", email: "jamie@sparks.com.au", licence: "A123456" },
    job: { name: "Unit 4 inspection", number: "J-1042", siteAddress: "12 Smith St, Brunswick VIC 3056" },
    client: { name: "Sam Lee", businessName: "Lee Property Group", email: "sam@leeproperty.com.au", phone: "0411 222 333", address: "4 High St, Northcote VIC 3070" },
    sections: [
      { title: "Attendance", body: "I attended the site on behalf of the owner to inspect the switchboard and kitchen circuits after the tenant reported tripping." },
      { title: "Recommendations", body: "Tighten the neutral link connections and fit RCD protection to the kitchen power circuits." },
    ],
    standards: [],
    items: [
      { number: 1, title: "Loose wiring", severity: { name: "Dangerous", colour: "RED" }, location: "Switchboard", notes: "Neutral link screw loose.", standards: [], photos: [photo("Main switchboard"), photo("Neutral link")] },
      { number: 2, title: "No RCD protection", severity: { name: "High", colour: "AMBER" }, location: "Kitchen", notes: "Power circuits not protected by an RCD.", standards: [], photos: [photo("Kitchen GPO")] },
      { number: 3, title: "Missing labelling", severity: { name: "Medium", colour: "YELLOW" }, location: "Switchboard", notes: null, standards: [], photos: [] },
    ],
  };
}
