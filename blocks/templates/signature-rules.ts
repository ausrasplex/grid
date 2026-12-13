// Signatures (docs/templates-block.md "Signatures"): the rules that don't
// need the database. Which designs a person may use and which one is their
// Default, and putting a drawn signature where `{signature}` (or the
// Signature element) is. Pure, so it runs in the tests.

import type { PlaceholderDef, PlaceholderValues } from "./types.ts";

/** The document type every signature design belongs to. */
export const SIGNATURE_DOC_TYPE = "templates.signature";

/**
 * Stands in for the signature while a document or email is drawn; swapped
 * for the signature's HTML afterwards (a design is tables and pictures,
 * which can't go through a placeholder's escaped text).
 */
export const SIGNATURE_TOKEN = "[[GRID-SIGNATURE-7F3A]]";

/** `{signature}`, `{signature|Jamie}`. */
const SIGNATURE_PLACEHOLDER = /\{signature((?:\|[^{}]*)?)\}/g;

// ---------------------------------------------------------------------
// Who uses which design
// ---------------------------------------------------------------------

export type AssignmentTarget = "everyone" | "role" | "department" | "member";
export type AssignmentUse = "default" | "allowed";

export interface AssignmentRow {
  templateId: string;
  target: AssignmentTarget | string;
  /** The role, department or person's id; "" for everyone. */
  targetId: string;
  use: AssignmentUse | string;
}

export interface PersonPlace {
  userId: string;
  roleId: string | null;
  /** Departments they're in (none until Departments arrive). */
  departmentIds: string[];
}

export interface DesignsForPerson {
  /** Every design they can use, their Default first. */
  allowed: string[];
  /** The one used unless they pick another. Null when nothing is set up for them. */
  defaultId: string | null;
}

/** Most specific first: a member's own beats their department's, which beats their role's, which beats everyone's. */
const SPECIFIC: Record<string, number> = { member: 0, department: 1, role: 2, everyone: 3 };

/** Whether an assignment is for this person. */
export function appliesTo(row: AssignmentRow, person: PersonPlace): boolean {
  if (row.target === "everyone") return true;
  if (row.target === "role") return !!person.roleId && row.targetId === person.roleId;
  if (row.target === "department") return person.departmentIds.includes(row.targetId);
  if (row.target === "member") return row.targetId === person.userId;
  return false;
}

/**
 * The designs a person may use and their Default. Two Defaults at the same
 * level only happen with two departments: the business's department order
 * decides (first in the list wins), else the department they joined first.
 * `existing` drops designs that have since been deleted.
 */
export function designsFor(rows: AssignmentRow[], person: PersonPlace, departmentOrder: string[] = [], existing?: Set<string>): DesignsForPerson {
  const mine = rows.filter((row) => appliesTo(row, person) && (!existing || existing.has(row.templateId)));
  const departmentRank = (id: string) => {
    const ordered = departmentOrder.indexOf(id);
    if (ordered >= 0) return ordered;
    const joined = person.departmentIds.indexOf(id);
    return departmentOrder.length + (joined >= 0 ? joined : person.departmentIds.length);
  };
  const defaults = mine
    .filter((row) => row.use === "default")
    .sort((first, second) => (SPECIFIC[first.target] ?? 9) - (SPECIFIC[second.target] ?? 9) || (first.target === "department" ? departmentRank(first.targetId) - departmentRank(second.targetId) : 0));
  const defaultId = defaults[0]?.templateId ?? null;
  const allowed = [...new Set([...(defaultId ? [defaultId] : []), ...mine.map((row) => row.templateId)])];
  return { allowed, defaultId };
}

/**
 * The design to draw: one picked for this email, else the one they chose
 * in Profile › My signature, else their Default. A pick they're no longer
 * allowed falls back (the Owner took it away).
 */
export function designToUse(designs: DesignsForPerson, choices: { picked?: string | null; chosen?: string | null }): string | null {
  if (choices.picked && designs.allowed.includes(choices.picked)) return choices.picked;
  if (choices.chosen && designs.allowed.includes(choices.chosen)) return choices.chosen;
  return designs.defaultId;
}

// ---------------------------------------------------------------------
// Placeholders a design fills in for each person
// ---------------------------------------------------------------------

const person = (name: string, description: string, sample: string): PlaceholderDef => ({ name, group: "Person", description, kind: "text", sample });

export const PERSON_PLACEHOLDERS: PlaceholderDef[] = [
  person("person_name", "Their name", "Jamie Spark"),
  person("person_first_name", "Their first name", "Jamie"),
  person("person_job_title", "Their job title (set in Settings › Emails › Signatures)", "Electrician"),
  person("person_role", "Their role in the business: Owner, Foreman, Employee…", "Owner"),
  person("person_department", "Their department, or departments joined with · (when Departments arrive)", ""),
  person("person_mobile", "Their mobile (their signature details, else the phone on their Profile)", "0412 345 678"),
  person("person_email", "Their email", "jamie@sparks.com.au"),
];

/** The `{signature}` placeholder every document and email has. */
export const SIGNATURE_PLACEHOLDER_DEF: PlaceholderDef = {
  name: "signature",
  group: "Signature",
  description: "The signature of the person it's from (Settings › Emails › Signatures). {signature|Jamie} shows Jamie when there isn't one",
  kind: "text",
  sample: "",
};

export interface PersonDetails {
  name: string | null;
  email: string | null;
  jobTitle: string | null;
  role: string | null;
  departments: string[];
  mobile: string | null;
}

const firstWord = (name: string | null) => name?.trim().split(/\s+/)[0] || null;

/** A person's placeholder values; all empty for a signature with nobody's details (the business's own). */
export function personValues(details: PersonDetails | null): PlaceholderValues {
  return {
    person_name: details?.name?.trim() || null,
    person_first_name: firstWord(details?.name ?? null),
    person_job_title: details?.jobTitle?.trim() || null,
    person_role: details?.role?.trim() || null,
    person_department: details?.departments.length ? details.departments.join(" · ") : null,
    person_mobile: details?.mobile?.trim() || null,
    person_email: details?.email?.trim() || null,
  };
}

// ---------------------------------------------------------------------
// Putting the signature in
// ---------------------------------------------------------------------

/** A drawn design, ready to go into documents and emails. Kept on sent documents so they never change. */
export interface FrozenSignature {
  /** Tables and inline styles; pictures as data: URLs (emails turn them into attachments). */
  html: string;
  /** For emails without HTML. */
  text: string;
  /** The design's version it was drawn with (null: no design). */
  versionId: string | null;
  /** Whose it is (null: the business's own, no person). */
  userId: string | null;
}

/**
 * `{signature}` typed into a value (the Message box) becomes the stand-in, so
 * it's drawn like the template's own; with no signature, its fallback.
 */
export function markTypedSignature(values: PlaceholderValues, hasSignature: boolean): PlaceholderValues {
  const marked: PlaceholderValues = {};
  for (const [name, value] of Object.entries(values)) {
    marked[name] = typeof value === "string" ? value.replace(SIGNATURE_PLACEHOLDER, (_whole, pipes: string) => (hasSignature ? SIGNATURE_TOKEN : (pipes ?? "").replace(/^\|/, ""))) : value;
  }
  return marked;
}

/** True when the text asks for a signature. */
export const asksForSignature = (text: string) => new RegExp(SIGNATURE_PLACEHOLDER.source).test(text) || text.includes(SIGNATURE_TOKEN);

/**
 * Swaps the stand-in for the signature's HTML. A paragraph it sits in is
 * split around it (a design is tables, which can't go inside a <p>), and
 * line breaks left at the split are dropped. Without a signature, the
 * stand-in just goes.
 */
export function insertSignature(html: string, signatureHtml: string | null): string {
  if (!html.includes(SIGNATURE_TOKEN)) return html;
  const fragment = signatureHtml ?? "";
  const edgeBreaks = /^(?:\s|<br\s*\/?>)+|(?:\s|<br\s*\/?>)+$/g;
  const withParagraphs = html.replace(/<p(\s[^>]*)?>((?:(?!<\/p>)[\s\S])*?)<\/p>/g, (whole, attributes: string | undefined, inside: string) => {
    if (!inside.includes(SIGNATURE_TOKEN)) return whole;
    return inside
      .split(SIGNATURE_TOKEN)
      .map((piece) => piece.replace(edgeBreaks, ""))
      .map((piece) => (piece ? `<p${attributes ?? ""}>${piece}</p>` : ""))
      .join(fragment);
  });
  return withParagraphs.split(SIGNATURE_TOKEN).join(fragment);
}

/** The same for plain text (an email with no template). */
export function insertSignatureText(text: string, signatureText: string | null): string {
  return text
    .replace(SIGNATURE_PLACEHOLDER, (_whole, pipes: string) => (signatureText ? signatureText : (pipes ?? "").replace(/^\|/, "")))
    .split(SIGNATURE_TOKEN)
    .join(signatureText ?? "")
    .replace(/\n{3,}/g, "\n\n");
}

/** A drawn signature arriving from the phone: a PNG data URL, as bytes. Null when it isn't a PNG. */
export function pngFromDataUrl(dataUrl: string): Buffer | null {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const bytes = Buffer.from(match[1]!, "base64");
  // PNG's eight-byte signature, then the IHDR chunk with the width and height.
  const isPng = bytes.length > 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && bytes.subarray(12, 16).toString("ascii") === "IHDR";
  return isPng ? bytes : null;
}

/** A PNG's width and height from its header. */
export function pngSize(bytes: Buffer): { width: number; height: number } {
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
