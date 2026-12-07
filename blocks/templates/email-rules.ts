// Rules for emails drawn from templates (docs/templates-block.md "Email
// templates"). No database, so they're tested on their own.

import { convert } from "html-to-text";
import type { PlaceholderValue, PlaceholderValues } from "./types.ts";

/**
 * The plain-text version of an email, from its HTML: the same words in the
 * same order, links written out after their words, pictures and the hidden
 * preview line left out.
 */
export function textFromHtml(html: string): string {
  return convert(html, {
    wordwrap: false,
    formatters: {
      // Table cells side by side: a space between them, and "Label: value" in a details box.
      cell: (element, walk, builder) => {
        walk(element.children, builder);
        builder.addInline(" ");
      },
      label: (element, walk, builder) => {
        walk(element.children, builder);
        builder.addInline(": ");
      },
    },
    selectors: [
      { selector: ".preheader", format: "skip" },
      { selector: "img", format: "skip" },
      { selector: "a", options: { hideLinkHrefIfSameAsText: true, linkBrackets: ["(", ")"] } },
      { selector: "h1", options: { uppercase: false } },
      { selector: "h2", options: { uppercase: false } },
      { selector: "h3", options: { uppercase: false } },
      { selector: "table", format: "block" },
      { selector: "tr", format: "block" },
      { selector: "td", format: "cell" },
      { selector: "td.detail-label", format: "label" },
    ],
  })
    .split("\n")
    .map((line) => line.replace(/[ \t ‌]+$/g, "").replace(/^[ \t ‌]+/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface BusinessDetails {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
}

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const digits = (text: string) => text.replace(/\D/g, "");

/**
 * What a client email must show that this one doesn't (the "Required
 * content" check): the business's name, a way to contact it (phone or
 * email) and its address, each only when Branding has it.
 */
export function missingDetails(text: string, business: BusinessDetails): string[] {
  const words = squash(text);
  const missing: string[] = [];
  if (business.name.trim() && !words.includes(squash(business.name))) missing.push("Business name");
  const phoneShown = !!business.phone && digits(business.phone).length >= 6 && digits(text).includes(digits(business.phone));
  const emailShown = !!business.email && words.includes(business.email.toLowerCase().trim());
  if ((business.phone || business.email) && !phoneShown && !emailShown) missing.push("Phone or email");
  if (business.address?.trim() && !words.includes(squash(business.address))) missing.push("Address");
  return missing;
}

/** The plain line added to an email that's missing some of the business's details. */
export function fallbackDetailsLine(business: BusinessDetails): string {
  return [business.name, business.address, business.phone, business.email].map((part) => part?.trim()).filter(Boolean).join("  ·  ");
}

/**
 * Placeholder values sent with an email, kept only when they're values Grid
 * understands (text, empty, a date or an amount). Anything else is dropped.
 */
export function cleanValues(values: Record<string, unknown>): PlaceholderValues {
  const out: PlaceholderValues = {};
  for (const [name, value] of Object.entries(values ?? {})) {
    if (!/^[a-z][a-z0-9_]*$/.test(name)) continue;
    const kept = cleanValue(value);
    if (kept !== undefined) out[name] = kept;
  }
  return out;
}

function cleanValue(value: unknown): PlaceholderValue | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value !== "object") return undefined;
  const input = value as Record<string, unknown>;
  if (input.kind === "date" && typeof input.iso === "string") return { kind: "date", iso: input.iso };
  if (input.kind === "money" && typeof input.cents === "number" && typeof input.currency === "string" && typeof input.locale === "string") {
    return { kind: "money", cents: input.cents, currency: input.currency, locale: input.locale };
  }
  return undefined;
}

/**
 * Double quotes inside style="" (a font's name: font-family: &quot;Roboto&quot;)
 * as single quotes, which juice can read (it throws on &quot;). Font names
 * never have quotes in them (fonts-rules.ts).
 */
export function singleQuotesInStyles(html: string): string {
  return html.replace(/ style="([^"]*)"/g, (whole, css: string) => (css.includes("&quot;") ? ` style="${css.replace(/&quot;/g, "'")}"` : whole));
}

export interface InlinePicture {
  filename: string;
  content: Uint8Array;
  contentType: string;
  cid: string;
}

/**
 * Pictures in the email (the logo) go as attachments shown inside it, not as
 * data: addresses, which Gmail and Outlook won't show. The same picture
 * twice goes once.
 */
export function embedPictures(html: string): { html: string; pictures: InlinePicture[] } {
  const pictures: InlinePicture[] = [];
  const byData = new Map<string, string>();
  const replaced = html.replace(/src="data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)"/g, (_match, mime: string, data: string) => {
    let cid = byData.get(data);
    if (!cid) {
      cid = `picture-${pictures.length + 1}@grid`;
      byData.set(data, cid);
      const extension = mime === "image/jpeg" ? "jpg" : mime.slice("image/".length);
      pictures.push({ filename: `picture-${pictures.length + 1}.${extension}`, content: Uint8Array.from(Buffer.from(data, "base64")), contentType: mime, cid });
    }
    return `src="cid:${cid}"`;
  });
  return { html: replaced, pictures };
}
