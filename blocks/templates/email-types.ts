// What a Block gives to register an email type (docs/templates-block.md
// "Email templates"), and helpers for building its starter. A Block lists
// the email in its manifest:
//
//   documentTypes: [{ id: "quotes.sentEmail", name: "Quote sent", kind: "email",
//     load: async () => (await import("./emails")).sentEmail }]
//
// and sends it with its placeholder values on the mail:
//
//   app().mail.send({ to, subject, text, template: { type: "quotes.sentEmail", values } }, { companyId })
//
// `subject` and `text` stay as they are when the business has no template
// for it, or it can't be drawn.

import { defaultContent, newElement, richFromText, type ElementShape } from "./content.ts";
import type { DocumentTypeParts, ElementNode, FieldDef, FieldValues, PlaceholderDef, PlaceholderValues, Starter, TemplateContent } from "./types.ts";

export interface EmailStarterSpec {
  key: string;
  name: string;
  description: string;
  isDefault?: boolean;
  subject: string;
  preheader?: string;
  body: ElementNode[];
}

export interface EmailTypeSpec {
  /** This email's own placeholders; the business's ({company_name}…) come with every email. */
  placeholders: PlaceholderDef[];
  starters: EmailStarterSpec[];
  /** The subject a new blank template starts with. */
  subject: string;
}

/** Every email template's own settings: its subject and the line after it in the inbox. */
export function emailSettingFields(subject: string): FieldDef[] {
  return [
    { key: "subject", label: "Subject", kind: "text", hint: "Placeholders work here.", default: subject },
    { key: "preheader", label: "Preview line", kind: "text", hint: "The grey line after the subject in most inboxes. Leave it empty to let the email app pick.", default: "" },
  ];
}

/** The content an email starts with: the light background around a white card. */
export function emailContent(body: ElementNode[]): TemplateContent {
  const base = defaultContent();
  return { ...base, page: { ...base.page, background: "theme:light" }, body };
}

/** A Block's email type as the parts the templates block needs. Data is the placeholder values themselves. */
export function emailTypeParts(spec: EmailTypeSpec): DocumentTypeParts<PlaceholderValues> {
  const starters: Starter[] = spec.starters.map((starter) => ({
    key: starter.key,
    name: starter.name,
    description: starter.description,
    isDefault: starter.isDefault,
    content: emailContent(starter.body),
    settings: { subject: starter.subject, preheader: starter.preheader ?? "" } satisfies FieldValues,
  }));
  return {
    placeholders: spec.placeholders,
    elements: [],
    starters,
    sample: () => Object.fromEntries(spec.placeholders.map((placeholder) => [placeholder.name, placeholder.sample || null])),
    values: (data) => data,
    settings: async () => emailSettingFields(spec.subject),
    title: () => "Email",
  };
}

// ---------------------------------------------------------------------
// Building starters: the same elements the editor adds
// ---------------------------------------------------------------------

// Fields are filled in from the element list when a starter is copied
// (cleanContent), so a starter only names what differs from the defaults.
const shape = (type: string, slots?: number): ElementShape => ({ type, fields: [], styleGroups: [], slots: slots ? () => slots : undefined });
const node = (type: string, options: FieldValues = {}, style: FieldValues = {}): ElementNode => ({ ...newElement(shape(type)), options, style });

export const emailStarter = {
  header: (options: FieldValues = {}) => node("email.header", options, { spaceBelow: 18 }),
  heading: (text: string, level: "1" | "2" | "3" = "2") => node("heading", { text, level }, { spaceBelow: 10 }),
  /** Rich text from plain lines (blank line = empty paragraph). Placeholders work. */
  text: (text: string, style: FieldValues = {}) => node("text", { content: richFromText(text) }, { spaceBelow: 14, ...style }),
  /** What was typed when sending, else Grid's usual words ({message}). */
  message: (text = "{message}") => node("email.message", { text }, { spaceBelow: 16 }),
  details: (lines: string, title = "") =>
    node("email.details", { lines, title, highlight: true }, { backgroundColor: "theme:light", paddingTop: 12, paddingRight: 14, paddingBottom: 12, paddingLeft: 14, borderRadius: 6, spaceBelow: 18 }),
  button: (label: string, link: string, showWhen?: string) => ({ ...node("button", { label, link, look: "filled", size: "medium", fullWidth: true }, { spaceBelow: 18 }), showWhen: showWhen ?? null }),
  code: () => node("email.code", { text: "{code}", size: "large" }, { backgroundColor: "theme:light", paddingTop: 14, paddingBottom: 14, align: "center", borderRadius: 6, spaceBelow: 16 }),
  divider: () => node("divider", {}, { spaceAbove: 6, spaceBelow: 14 }),
  footer: () => node("email.footer", {}, { textColor: "theme:muted", spaceBelow: 0 }),
  /** The sender's signature (Settings › Emails › Signatures); their name when nobody has one. */
  signature: () => node("signature", { fallback: "{sender_name}" }, { spaceBelow: 16 }),
  /** Small grey text (the "You can ignore this" line). */
  note: (text: string) => node("text", { content: richFromText(text) }, { textColor: "theme:muted", fontSize: "sm", spaceBelow: 14 }),
};

/** A placeholder of this email: name, group, what it is and a sample. */
export const placeholder = (name: string, group: string, description: string, sample: string, kind: PlaceholderDef["kind"] = "text"): PlaceholderDef => ({ name, group, description, kind, sample });

/** Placeholders most client emails have; `message` is the usual words for this email. */
export function clientEmailPlaceholders(messageSample: string): PlaceholderDef[] {
  return [
    placeholder("client_name", "Client", "The client's name (or their business)", "Sam Taylor"),
    placeholder("client_first_name", "Client", "Who it's to, first name only: the contact person, else the client", "Sam"),
    placeholder("message", "Email", "What was typed in the Message box when sending, else Grid's usual words", messageSample),
    placeholder("sender_name", "Email", "Who sent it", "Jamie Spark"),
    placeholder("sender_email", "Email", "Their email (replies go there)", "jamie@sparks.com.au"),
  ];
}

/** The first word of a name, for "Hi Sam". */
export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;
