// What a template is made of, and what a Block gives the templates block
// when it registers a document type (docs/templates-block.md). Types only,
// so both the server and the editor screen can use them.

import type { ReactNode } from "react";
import type { RequestContext } from "@grid/core";

// ---------------------------------------------------------------------
// Fields: an element's options, a template's settings. Values are always
// from fixed lists and ranges, checked on the server (content.ts).
// ---------------------------------------------------------------------

export interface Choice {
  value: string;
  label: string;
}

interface FieldBase {
  key: string;
  label: string;
  hint?: string;
  /** Only shown when another field has one of these values: { key: "kind", values: ["image"] }. */
  showIf?: { key: string; values: (string | boolean)[] };
}

export type FieldDef =
  | (FieldBase & { kind: "select"; choices: Choice[]; default: string })
  | (FieldBase & { kind: "multi"; choices: Choice[]; default: string[] })
  | (FieldBase & { kind: "toggle"; default: boolean })
  | (FieldBase & { kind: "number"; min: number; max: number; step?: number; unit?: string; default: number })
  /** Plain text; `{placeholders}` work in it. */
  | (FieldBase & { kind: "text"; multiline?: boolean; placeholder?: string; default: string })
  | (FieldBase & { kind: "richtext"; default: RichDoc })
  /** "theme:accent", "theme:text", "theme:muted", "theme:paper" or "#rrggbb"; "" = inherit. */
  | (FieldBase & { kind: "color"; default: string })
  /** An uploaded picture (StoredFile id) or "logo"; "" = none. */
  | (FieldBase & { kind: "image"; default: string });

export type FieldValues = Record<string, unknown>;

// ---------------------------------------------------------------------
// Rich text: TipTap's JSON, cleaned to a short list of nodes and marks.
// ---------------------------------------------------------------------

export interface RichMark {
  type: "bold" | "italic" | "underline" | "link" | "textStyle";
  attrs?: { href?: string; color?: string };
}

export interface RichNode {
  type: "doc" | "paragraph" | "heading" | "text" | "bulletList" | "orderedList" | "listItem" | "blockquote" | "hardBreak" | "placeholder";
  attrs?: { level?: number; name?: string; textAlign?: string };
  text?: string;
  marks?: RichMark[];
  content?: RichNode[];
}

export type RichDoc = RichNode & { type: "doc" };

// ---------------------------------------------------------------------
// The template itself
// ---------------------------------------------------------------------

export interface ElementNode {
  /** Unique in the template: drag-and-drop and the editor's selection use it. */
  id: string;
  /** "heading", "columns", "quotes.lineItems"… */
  type: string;
  options: FieldValues;
  style: FieldValues;
  /** Only shown when this placeholder has a value. */
  showWhen?: string | null;
  /** On the PDF, the online view, or both. */
  showIn?: "both" | "pdf" | "online";
  /** Columns and sections: one list of elements per column (a section has one). */
  children?: ElementNode[][];
}

export interface TemplateContent {
  page: {
    size: "A4" | "Letter";
    orientation: "portrait" | "landscape";
    margins: "narrow" | "normal" | "wide";
    /** "" = white. */
    background: string;
    /** Pictures and shapes pinned to the page's edges or behind it: waves, bands (art.ts). */
    art: PageArt[];
  };
  defaults: {
    /** "theme" = the business's font (Sans for now). */
    fontFamily: string;
    fontSize: string;
    /** "" = the theme's. */
    textColor: string;
    /** "" = the Branding colour. */
    accentColor: string;
    /** Content width: "full" or a % of the page. */
    contentWidth: string;
  };
  footer: {
    /** Small print on every page; placeholders work. "" = the Branding footer. */
    text: string;
    pageNumbers: boolean;
  };
  body: ElementNode[];
}

// ---------------------------------------------------------------------
// Page art (docs/templates-block.md "Page art"): pictures and shapes on the
// page itself, out to the edge of the paper, behind or in front of the content.
// ---------------------------------------------------------------------

export interface PageArt {
  id: string;
  /** "picture" (an upload or the logo) or one of the shapes drawn in code: "wave", "waves", "curve", "slant". */
  kind: string;
  /** A picture's StoredFile id or "logo". */
  image: string;
  /** The shape's colours ("theme:accent", "#0ea5e9"); the second is the back wave of "waves". */
  colour: string;
  colour2: string;
  /** "top" | "bottom" | "left" | "right" | "full" (the whole page). */
  place: string;
  /** "all" | "first" | "notFirst" | "last". */
  pages: string;
  /** How far it reaches in from its edge, mm (ignored for the whole page). */
  size: number;
  /** "stretch" | "cover" | "contain". */
  fit: string;
  /** "none" | "horizontal" | "vertical" | "both". */
  flip: string;
  /** 10–100 %. */
  opacity: number;
  /** "behind" the content, or "front" (over it). */
  layer: string;
  /** Make the page's margin at least this deep, so text doesn't run under it. */
  keepClear: boolean;
}

// ---------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------

export type PlaceholderKind = "text" | "date" | "money" | "image";

export interface PlaceholderDef {
  name: string;
  /** "Quote", "Client", "Business", "Page". */
  group: string;
  description: string;
  kind: PlaceholderKind;
  sample: string;
}

/** A placeholder's value when rendering: text, or a date/amount that filters can format. */
export type PlaceholderValue =
  | string
  | null
  | { kind: "date"; iso: string }
  | { kind: "money"; cents: number; currency: string; locale: string };

export type PlaceholderValues = Record<string, PlaceholderValue>;

// ---------------------------------------------------------------------
// Elements
// ---------------------------------------------------------------------

export type StyleGroup = "colours" | "spacing" | "border" | "size" | "alignment" | "shadow" | "text";

/** What an element's render function gets. */
export interface RenderInput<Data = unknown> {
  node: ElementNode;
  /** Its options, cleaned and with defaults filled in. */
  options: FieldValues;
  values: PlaceholderValues;
  /** The document type's own data (a quote's snapshot…). */
  data: Data;
  theme: RenderTheme;
  /** Fills `{placeholders}` in a piece of text. */
  fill: (text: string) => string;
  /** Rich text as HTML elements. */
  rich: (doc: RichDoc | undefined) => ReactNode;
  /** A colour field's value as CSS ("theme:accent" → the accent). */
  colour: (value: string) => string | undefined;
  /** Draws child elements (columns, sections). */
  children: (nodes: ElementNode[]) => ReactNode;
  format: "pdf" | "html";
  /** In the editor's preview: show empty states instead of nothing. */
  preview: boolean;
}

export interface RenderTheme {
  companyName: string;
  logoDataUrl: string | null;
  accent: string;
  text: string;
  muted: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  website: string | null;
  licenceLabel: string | null;
  licenceNumber: string | null;
  footerText: string | null;
  /** Pictures used by image elements, already as data: URLs (no network while rendering). */
  images: Record<string, string>;
}

export interface ElementDef<Data = unknown> {
  type: string;
  label: string;
  /** "Layout", "Text", "Quote"… in the editor's list. */
  group: string;
  description: string;
  /** An icon name from @grid/ui. */
  icon: string;
  fields: FieldDef[];
  styleGroups: StyleGroup[];
  /** Columns and sections hold other elements. */
  container?: { slots: (options: FieldValues) => number };
  /** At most one of these per template (the acceptance box). */
  single?: boolean;
  render: (input: RenderInput<Data>) => ReactNode;
}

/** What the editor screen gets for an element: everything but render. */
export type ElementMeta = Omit<ElementDef, "render" | "container"> & { container: boolean };

// ---------------------------------------------------------------------
// Document types
// ---------------------------------------------------------------------

export interface Starter {
  /** Stable, so a starter is only copied once: "quick". */
  key: string;
  name: string;
  description: string;
  isDefault?: boolean;
  content: TemplateContent;
  settings?: FieldValues;
}

/** What `DocumentTypeDef.load()` returns. */
export interface DocumentTypeParts<Data = unknown> {
  placeholders: PlaceholderDef[];
  elements: ElementDef<Data>[];
  starters: Starter[];
  /** Data for the editor's preview when no real record is picked. */
  sample: () => Data;
  /** Placeholder values from the data. */
  values: (data: Data) => PlaceholderValues;
  /** A real record, permission-checked (the editor's "Preview with"). */
  load?: (ctx: RequestContext, recordId: string) => Promise<Data>;
  /** Records to pick for the preview: the latest few. */
  recent?: (ctx: RequestContext) => Promise<{ id: string; label: string }[]>;
  /** Settings a template of this type has (the quote's T&C file). */
  settings?: (ctx: RequestContext) => Promise<FieldDef[]>;
  /** The document's title in the browser tab and file name. */
  title: (data: Data) => string;
  /** Adds a big word across the page (DRAFT). */
  watermark?: (data: Data) => string | null;
}
