// {placeholders} in template text (docs/templates-block.md "Placeholders"):
//   {client_name}                      the value
//   {client_contact_name|Sir/Madam}    a fallback when it's empty
//   {quote_date|date:"d MMM yyyy"}     a date, formatted
//   {quote_total|currency}             an amount as money
//   {client_name|upper}                upper, lower or title case
// Pure, no imports beyond types, so it runs in the editor and the tests.

import type { PlaceholderDef, PlaceholderValue, PlaceholderValues } from "./types.ts";

const PATTERN = /\{([a-z][a-z0-9_]*)((?:\|[^{}]*)?)\}/g;
const FILTERS = new Set(["date", "currency", "upper", "lower", "title"]);

/** Placeholders every document has (the business's details and the page come from the templates block). */
export const SHARED_PLACEHOLDERS: PlaceholderDef[] = [
  { name: "company_name", group: "Business", description: "Your business name", kind: "text", sample: "Sparks Electrical" },
  { name: "company_abn", group: "Business", description: "Your ABN (or other registration number)", kind: "text", sample: "12 345 678 901" },
  { name: "company_registration", group: "Business", description: "Label and number together: ABN 12 345 678 901 (empty when there's no number)", kind: "text", sample: "ABN 12 345 678 901" },
  { name: "company_registration_label", group: "Business", description: "What the number is called: ABN, VAT No.", kind: "text", sample: "ABN" },
  { name: "company_address", group: "Business", description: "Your address from Branding", kind: "text", sample: "12 Smith St, Brunswick VIC 3056" },
  { name: "company_phone", group: "Business", description: "Your phone from Branding", kind: "text", sample: "0400 123 456" },
  { name: "company_email", group: "Business", description: "Your email from Branding", kind: "text", sample: "office@sparks.com.au" },
  { name: "company_website", group: "Business", description: "Your website from Branding", kind: "text", sample: "sparks.com.au" },
  { name: "company_licence", group: "Business", description: "Licence label and number: REC 12345", kind: "text", sample: "REC 12345" },
  { name: "company_logo", group: "Business", description: "Your logo (in an image element)", kind: "image", sample: "" },
  { name: "today", group: "Page", description: "The day the document is made", kind: "date", sample: "29 Nov 2026" },
  { name: "generated_by_name", group: "Page", description: "Who made the document", kind: "text", sample: "Jamie Spark" },
];

/** Page numbers only exist in the PDF footer. */
export const FOOTER_PLACEHOLDERS: PlaceholderDef[] = [
  { name: "page", group: "Page", description: "This page's number (footer only)", kind: "text", sample: "1" },
  { name: "pages", group: "Page", description: "How many pages (footer only)", kind: "text", sample: "2" },
];

export interface PlaceholderUse {
  name: string;
  filters: { name: string; argument: string | null }[];
  fallback: string | null;
}

function parsePipes(pipes: string): Omit<PlaceholderUse, "name"> {
  const filters: PlaceholderUse["filters"] = [];
  let fallback: string | null = null;
  // Split on | outside quotes.
  const pieces: string[] = [];
  let current = "";
  let quoted = false;
  for (const character of pipes) {
    if (character === '"') quoted = !quoted;
    if (character === "|" && !quoted) {
      pieces.push(current);
      current = "";
    } else current += character;
  }
  pieces.push(current);
  for (const piece of pieces.slice(1)) {
    const match = /^([a-z]+)(?::"([^"]*)")?$/.exec(piece.trim());
    if (match && FILTERS.has(match[1]!)) filters.push({ name: match[1]!, argument: match[2] ?? null });
    else fallback = piece;
  }
  return { filters, fallback };
}

/** Every placeholder used in a piece of text. */
export function placeholdersIn(text: string): PlaceholderUse[] {
  const uses: PlaceholderUse[] = [];
  for (const match of text.matchAll(PATTERN)) uses.push({ name: match[1]!, ...parsePipes(match[2] ?? "") });
  return uses;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** d, dd, M, MM, MMM, MMMM, yy, yyyy, EEE, EEEE: "d MMM yyyy" → "3 Dec 2026". */
export function formatDate(date: Date, pattern = "d MMM yyyy"): string {
  const parts: Record<string, string> = {
    yyyy: String(date.getFullYear()),
    yy: String(date.getFullYear()).slice(-2),
    MMMM: MONTHS[date.getMonth()]!,
    MMM: MONTHS[date.getMonth()]!.slice(0, 3),
    MM: String(date.getMonth() + 1).padStart(2, "0"),
    M: String(date.getMonth() + 1),
    EEEE: DAYS[date.getDay()]!,
    EEE: DAYS[date.getDay()]!.slice(0, 3),
    dd: String(date.getDate()).padStart(2, "0"),
    d: String(date.getDate()),
  };
  return pattern.replace(/yyyy|yy|MMMM|MMM|MM|M|EEEE|EEE|dd|d/g, (token) => parts[token]!);
}

export function formatMoneyValue(cents: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale || "en-AU", { style: "currency", currency: currency || "AUD" }).format(cents / 100);
}

const titleCase = (text: string) => text.toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (_all, before: string, letter: string) => before + letter.toUpperCase());

/** A value as text, after any filters. */
export function valueText(value: PlaceholderValue | undefined, filters: PlaceholderUse["filters"]): string {
  let text: string;
  if (value == null) text = "";
  else if (typeof value === "string") text = value;
  else if (value.kind === "date") {
    const date = new Date(value.iso);
    const dateFilter = filters.find((filter) => filter.name === "date");
    text = Number.isNaN(date.getTime()) ? "" : formatDate(date, dateFilter?.argument ?? undefined);
  } else text = formatMoneyValue(value.cents, value.currency, value.locale);
  for (const filter of filters) {
    if (filter.name === "upper") text = text.toUpperCase();
    else if (filter.name === "lower") text = text.toLowerCase();
    else if (filter.name === "title") text = titleCase(text);
    else if (filter.name === "currency" && typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) text = formatMoneyValue(Math.round(Number(value) * 100), "AUD", "en-AU");
  }
  return text;
}

/**
 * Fills every placeholder in the text. Unknown or empty ones become their
 * fallback, or nothing. `keepUnknown` leaves unknown ones as typed (the
 * editor's preview, so they're easy to spot).
 */
export function fillText(text: string, values: PlaceholderValues, options: { keepUnknown?: boolean } = {}): string {
  return text.replace(PATTERN, (whole, name: string, pipes: string) => {
    if (!(name in values)) return options.keepUnknown ? whole : (parsePipes(pipes ?? "").fallback ?? "");
    const use = parsePipes(pipes ?? "");
    const filled = valueText(values[name], use.filters);
    return filled || use.fallback || "";
  });
}

/** True when a placeholder has something to show (for "Show only when"). */
export function hasValue(values: PlaceholderValues, name: string): boolean {
  const value = values[name];
  if (value == null) return false;
  if (typeof value === "string") return value.trim() !== "";
  return true;
}

/** Placeholder names used in the text that aren't in the list. */
export function unknownPlaceholders(text: string, known: Iterable<string>): string[] {
  const knownNames = new Set(known);
  return [...new Set(placeholdersIn(text).map((use) => use.name).filter((name) => !knownNames.has(name)))];
}
