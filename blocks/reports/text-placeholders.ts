// Placeholders in a report's own words (docs/reports-block.md "Placeholders"):
// type "I attended {site} today" in a Section, an item's title or notes, and
// the PDF and the sent copy say "I attended 20 Thomas Drive, Sunshine West
// today". The words keep {site} while you write. Same engine as the
// Document templates ({name|fallback}, {date|date:"EEEE d MMMM"}, |upper…).
// Pure: runs on the server, on screen (the "Shows as" line) and in the tests.

import { fillText } from "@grid/block-templates/placeholders";
import type { PlaceholderValue, PlaceholderValues } from "@grid/block-templates/types";

export interface TextPlaceholder {
  name: string;
  group: "Site" | "Job and report" | "Client" | "You and your business" | "This item";
  description: string;
  example: string;
  /** Only in an item's title and notes. */
  itemOnly?: boolean;
}

export const TEXT_PLACEHOLDERS: TextPlaceholder[] = [
  { name: "site", group: "Site", description: "The street and suburb", example: "20 Thomas Drive, Sunshine West" },
  { name: "site_address", group: "Site", description: "The full address", example: "20 Thomas Drive, Sunshine West VIC 3020" },
  { name: "street", group: "Site", description: "Number and street", example: "20 Thomas Drive" },
  { name: "suburb", group: "Site", description: "The suburb", example: "Sunshine West" },
  { name: "state", group: "Site", description: "The state", example: "VIC" },
  { name: "postcode", group: "Site", description: "The postcode", example: "3020" },
  { name: "site_name", group: "Site", description: "The site's name in Grid", example: "Thomas Drive townhouses" },

  { name: "job", group: "Job and report", description: "The job's name", example: "Leaking water meter" },
  { name: "job_number", group: "Job and report", description: "The job number", example: "J-1042" },
  { name: "report_number", group: "Job and report", description: "The report number", example: "R-1001" },
  { name: "report_title", group: "Job and report", description: "The report's title", example: "Plumbing inspection report" },
  { name: "date", group: "Job and report", description: "The report's date", example: "11 Dec 2026" },
  { name: "date_long", group: "Job and report", description: "The report's date in full", example: "Thursday 11 December 2026" },
  { name: "day", group: "Job and report", description: "The report's day of the week", example: "Thursday" },
  { name: "today", group: "Job and report", description: "Today's date (the day it's sent)", example: "12 Dec 2026" },
  { name: "item_count", group: "Job and report", description: "How many items", example: "3" },
  { name: "items_list", group: "Job and report", description: "Every item's title, one per line", example: "1. Leaking meter\n2. Corroded valve" },

  { name: "client", group: "Client", description: "Their name", example: "Sam Lee" },
  { name: "client_first_name", group: "Client", description: "Their first name", example: "Sam" },
  { name: "client_business", group: "Client", description: "Their business", example: "Second Plumbing Company" },
  { name: "client_or_business", group: "Client", description: "Their business, else their name", example: "Second Plumbing Company" },
  { name: "client_phone", group: "Client", description: "Their phone", example: "0411 222 333" },
  { name: "client_email", group: "Client", description: "Their email", example: "sam@secondplumbing.com.au" },
  { name: "client_address", group: "Client", description: "Their address", example: "4 High St, Northcote VIC 3070" },

  { name: "me", group: "You and your business", description: "Who prepared the report", example: "Jamie Spark" },
  { name: "my_first_name", group: "You and your business", description: "Their first name", example: "Jamie" },
  { name: "my_licence", group: "You and your business", description: "The licence on the report (from your Wallet)", example: "A123456" },
  { name: "company", group: "You and your business", description: "Your business name", example: "Sparks Electrical" },
  { name: "company_phone", group: "You and your business", description: "Your business phone", example: "0400 123 456" },
  { name: "company_email", group: "You and your business", description: "Your business email", example: "office@sparks.com.au" },
  { name: "company_abn", group: "You and your business", description: "Your ABN", example: "12 345 678 901" },
  { name: "company_licence", group: "You and your business", description: "Your business licence", example: "REC 12345" },

  { name: "item_number", group: "This item", description: "Its number on the report", example: "2", itemOnly: true },
  { name: "item_title", group: "This item", description: "Its title", example: "Leaking meter", itemOnly: true },
  { name: "severity", group: "This item", description: "Its severity tag", example: "High", itemOnly: true },
  { name: "location", group: "This item", description: "Where it is: level and room", example: "Ground floor · Laundry", itemOnly: true },
  { name: "building", group: "This item", description: "Its building", example: "Unit 4", itemOnly: true },
  { name: "level", group: "This item", description: "Its level", example: "Ground floor", itemOnly: true },
  { name: "room", group: "This item", description: "Its room", example: "Laundry", itemOnly: true },
  { name: "photo_count", group: "This item", description: "How many photos it has", example: "2", itemOnly: true },
];

/** What the report-wide placeholders are made from (pdf.ts gathers it). */
export interface ReportTextFacts {
  site: { name: string; street: string; suburb: string; state: string; postcode: string; address: string };
  job: { name: string; number: string | null };
  report: { number: string; title: string; day: string; itemTitles: string[] };
  client: { name: string; business: string | null; phone: string | null; email: string | null; address: string | null } | null;
  preparedBy: { name: string; licence: string | null };
  company: { name: string; phone: string | null; email: string | null; abn: string | null; licence: string | null };
}

/** What an item's own placeholders are made from. */
export interface ItemTextFacts {
  number: number;
  title: string;
  severity: string | null;
  building: string | null;
  level: string | null;
  room: string | null;
  location: string | null;
  photoCount: number;
}

const dateValue = (day: string): PlaceholderValue => ({ kind: "date", iso: `${day}T12:00:00.000Z` });
const firstWord = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] ?? null;
const orNull = (text: string | null | undefined) => (text?.trim() ? text.trim() : null);

/** The report-wide values. Empty ones fill as nothing, or their fallback: {client_first_name|there}. */
export function reportTextValues(facts: ReportTextFacts): PlaceholderValues {
  const street = orNull(facts.site.street);
  const suburb = orNull(facts.site.suburb);
  const longDate = new Date(`${facts.report.day}T12:00:00.000Z`);
  return {
    site: [street, suburb].filter(Boolean).join(", ") || orNull(facts.site.address) || orNull(facts.site.name),
    site_address: orNull(facts.site.address),
    street,
    suburb,
    state: orNull(facts.site.state),
    postcode: orNull(facts.site.postcode),
    site_name: orNull(facts.site.name),
    job: facts.job.name,
    job_number: facts.job.number,
    report_number: facts.report.number,
    report_title: facts.report.title,
    date: dateValue(facts.report.day),
    date_long: Number.isNaN(longDate.getTime()) ? null : longDate.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(",", ""),
    day: Number.isNaN(longDate.getTime()) ? null : longDate.toLocaleDateString("en-AU", { weekday: "long", timeZone: "UTC" }),
    today: { kind: "date", iso: new Date().toISOString() },
    item_count: String(facts.report.itemTitles.length),
    items_list: facts.report.itemTitles.length ? facts.report.itemTitles.map((title, index) => `${index + 1}. ${title}`).join("\n") : null,
    client: facts.client?.name ?? null,
    client_first_name: firstWord(facts.client?.name),
    client_business: facts.client?.business ?? null,
    client_or_business: facts.client?.business || facts.client?.name || null,
    client_phone: facts.client?.phone ?? null,
    client_email: facts.client?.email ?? null,
    client_address: facts.client?.address ?? null,
    me: facts.preparedBy.name,
    my_first_name: firstWord(facts.preparedBy.name),
    my_licence: facts.preparedBy.licence,
    company: facts.company.name,
    company_phone: facts.company.phone,
    company_email: facts.company.email,
    company_abn: facts.company.abn,
    company_licence: facts.company.licence,
  };
}

/** An item's values on top of the report's. */
export function itemTextValues(reportValues: PlaceholderValues, item: ItemTextFacts): PlaceholderValues {
  return {
    ...reportValues,
    item_number: String(item.number),
    item_title: item.title,
    severity: item.severity,
    location: item.location,
    building: item.building,
    level: item.level,
    room: item.room,
    photo_count: String(item.photoCount),
  };
}

/**
 * Fills a report's words. Placeholders it doesn't know stay as typed
 * ({sitee}), so a typo shows on the PDF instead of quietly vanishing.
 */
export function fillReportText(text: string, values: PlaceholderValues): string {
  return text.includes("{") ? fillText(text, values, { keepUnknown: true }) : text;
}

/** The names it knows that aren't in this place (an item placeholder in a Section): they fill as nothing. */
export function misplacedPlaceholders(text: string, inItem: boolean): string[] {
  const known = new Map(TEXT_PLACEHOLDERS.map((placeholder) => [placeholder.name, placeholder]));
  const used = [...text.matchAll(/\{([a-z][a-z0-9_]*)/g)].map((match) => match[1]!);
  return [...new Set(used.filter((name) => known.get(name)?.itemOnly && !inItem))];
}
