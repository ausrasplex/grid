// A template's content: the options every element shares, checking what
// the editor sends against the fields each element declares, and a few
// helpers (colours, contrast, walking the tree). Pure: the server, the
// editor and the tests all use it.

import { cleanArt } from "./art.ts";
import type { Choice, ElementNode, FieldDef, FieldValues, RichDoc, RichMark, RichNode, StyleGroup, TemplateContent } from "./types.ts";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));

export const FONTS = choices(
  ["theme", "Business font"],
  ["sans", "Sans"],
  ["serif", "Serif"],
  ["noto-sans", "Noto Sans"],
  ["noto-serif", "Noto Serif"],
  ["dejavu", "DejaVu Sans"],
  ["mono", "Mono"],
);

/** The fonts in the Docker image, so PDFs never fetch any. */
export const FONT_STACKS: Record<string, string> = {
  theme: '"Inter", "Noto Sans", "Liberation Sans", "DejaVu Sans", Arial, sans-serif',
  sans: '"Liberation Sans", Arial, Helvetica, sans-serif',
  serif: '"Liberation Serif", "Times New Roman", Times, serif',
  "noto-sans": '"Noto Sans", "Liberation Sans", Arial, sans-serif',
  "noto-serif": '"Noto Serif", "Liberation Serif", Georgia, serif',
  dejavu: '"DejaVu Sans", Verdana, sans-serif',
  mono: '"Liberation Mono", "DejaVu Sans Mono", Menlo, monospace',
};

export const FONT_SIZES = choices(["xs", "Extra small"], ["sm", "Small"], ["base", "Normal"], ["lg", "Large"], ["xl", "Extra large"], ["2xl", "2× large"], ["3xl", "3× large"]);
/** Points. */
export const FONT_SIZE_PT: Record<string, number> = { xs: 8, sm: 9, base: 10.5, lg: 12.5, xl: 15, "2xl": 19, "3xl": 24 };

const SIDES = choices(["top", "Top"], ["right", "Right"], ["bottom", "Bottom"], ["left", "Left"]);

/** The options every element can have, by group (docs/templates-block.md "Element options"). */
export const STYLE_FIELDS: Record<StyleGroup, FieldDef[]> = {
  colours: [
    { key: "textColor", label: "Text colour", kind: "color", default: "" },
    { key: "backgroundColor", label: "Background", kind: "color", default: "" },
  ],
  spacing: [
    { key: "paddingTop", label: "Padding top", kind: "number", min: 0, max: 48, step: 2, unit: "pt", default: 0 },
    { key: "paddingRight", label: "Padding right", kind: "number", min: 0, max: 48, step: 2, unit: "pt", default: 0 },
    { key: "paddingBottom", label: "Padding bottom", kind: "number", min: 0, max: 48, step: 2, unit: "pt", default: 0 },
    { key: "paddingLeft", label: "Padding left", kind: "number", min: 0, max: 48, step: 2, unit: "pt", default: 0 },
    { key: "spaceAbove", label: "Space above", kind: "number", min: 0, max: 72, step: 2, unit: "pt", default: 0 },
    { key: "spaceBelow", label: "Space below", kind: "number", min: 0, max: 72, step: 2, unit: "pt", default: 10 },
  ],
  border: [
    { key: "borderWidth", label: "Border width", kind: "number", min: 0, max: 8, step: 0.5, unit: "pt", default: 0 },
    { key: "borderStyle", label: "Border style", kind: "select", choices: choices(["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]), default: "solid" },
    { key: "borderColor", label: "Border colour", kind: "color", default: "" },
    { key: "borderSides", label: "Border sides", kind: "multi", choices: SIDES, default: ["top", "right", "bottom", "left"] },
    { key: "borderRadius", label: "Corner radius", kind: "number", min: 0, max: 24, step: 1, unit: "pt", default: 0 },
  ],
  size: [
    { key: "width", label: "Width", kind: "select", choices: choices(["100", "Full"], ["75", "75%"], ["66", "Two thirds"], ["50", "Half"], ["33", "A third"], ["25", "A quarter"]), default: "100" },
    { key: "maxWidth", label: "Most width", kind: "number", min: 0, max: 300, step: 5, unit: "mm", hint: "0 for no limit", default: 0 },
    { key: "minHeight", label: "Least height", kind: "number", min: 0, max: 280, step: 5, unit: "mm", default: 0 },
  ],
  alignment: [
    { key: "align", label: "Alignment", kind: "select", choices: choices(["left", "Left"], ["center", "Centre"], ["right", "Right"]), default: "left" },
    { key: "verticalAlign", label: "In a column", kind: "select", choices: choices(["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]), default: "top" },
  ],
  shadow: [{ key: "shadow", label: "Shadow", kind: "select", choices: choices(["none", "None"], ["subtle", "Subtle"], ["medium", "Medium"]), default: "none", hint: "PDF and online view" }],
  text: [
    { key: "fontFamily", label: "Font", kind: "select", choices: [{ value: "", label: "Template's font" }, ...FONTS], default: "" },
    { key: "fontSize", label: "Size", kind: "select", choices: [{ value: "", label: "Template's size" }, ...FONT_SIZES], default: "" },
    { key: "fontWeight", label: "Weight", kind: "select", choices: choices(["", "Normal"], ["500", "Medium"], ["700", "Bold"], ["800", "Extra bold"]), default: "" },
    { key: "italic", label: "Italic", kind: "toggle", default: false },
    { key: "underline", label: "Underline", kind: "toggle", default: false },
    { key: "lineHeight", label: "Line height", kind: "select", choices: choices(["", "Normal"], ["tight", "Tight"], ["relaxed", "Relaxed"], ["loose", "Loose"]), default: "" },
    { key: "letterSpacing", label: "Letter spacing", kind: "select", choices: choices(["", "Normal"], ["tight", "Tight"], ["wide", "Wide"], ["wider", "Wider"]), default: "" },
    { key: "textTransform", label: "Capitals", kind: "select", choices: choices(["", "As typed"], ["uppercase", "ALL CAPITALS"], ["lowercase", "all small"], ["capitalize", "Each Word"]), default: "" },
    { key: "linkColor", label: "Link colour", kind: "color", default: "" },
    { key: "linkUnderline", label: "Underline links", kind: "toggle", default: true },
  ],
};

export const STYLE_GROUP_LABELS: Record<StyleGroup, string> = {
  colours: "Colours",
  spacing: "Spacing",
  border: "Border",
  size: "Size",
  alignment: "Alignment",
  shadow: "Shadow",
  text: "Text",
};

export const styleFieldsFor = (groups: StyleGroup[]) => groups.flatMap((group) => STYLE_FIELDS[group]);

export const PAGE_FIELDS = {
  size: choices(["A4", "A4"], ["Letter", "Letter"]),
  orientation: choices(["portrait", "Upright"], ["landscape", "On its side"]),
  margins: choices(["narrow", "Narrow"], ["normal", "Normal"], ["wide", "Wide"]),
  contentWidth: choices(["full", "Full width"], ["90", "90%"], ["80", "80%"]),
};

/** Millimetres: top, right, bottom, left. */
export const MARGINS_MM: Record<string, [number, number, number, number]> = {
  narrow: [10, 10, 14, 10],
  normal: [16, 14, 18, 14],
  wide: [24, 22, 24, 22],
};

// ---------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------

const HEX = /^#[0-9a-f]{6}$/i;
const THEME_COLOURS = new Set(["theme:accent", "theme:text", "theme:muted", "theme:paper", "theme:white", "theme:light"]);

export const isColour = (value: unknown): value is string => typeof value === "string" && (value === "" || HEX.test(value) || THEME_COLOURS.has(value));

/** A colour value as CSS: theme colours from the template's palette. */
export function resolveColour(value: string, palette: { accent: string; text: string; muted: string }): string | undefined {
  if (!value) return undefined;
  if (value === "theme:accent") return palette.accent;
  if (value === "theme:text") return palette.text;
  if (value === "theme:muted") return palette.muted;
  if (value === "theme:paper" || value === "theme:white") return "#ffffff";
  if (value === "theme:light") return "#f3f4f6";
  return HEX.test(value) ? value : undefined;
}

function luminance(hex: string): number {
  const channel = (index: number) => {
    const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

/** WCAG contrast between two #rrggbb colours (1 to 21). Below 4.5 is hard to read. */
export function contrastRatio(first: string, second: string): number {
  if (!HEX.test(first) || !HEX.test(second)) return 21;
  const [lighter, darker] = [luminance(first), luminance(second)].sort((one, two) => two - one) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

// ---------------------------------------------------------------------
// Checking values
// ---------------------------------------------------------------------

/** Rich text cleaned to the nodes, marks and attributes Grid draws. */
export function cleanRich(value: unknown): RichDoc {
  const nodeTypes = new Set(["doc", "paragraph", "heading", "text", "bulletList", "orderedList", "listItem", "blockquote", "hardBreak", "placeholder"]);
  const markTypes = new Set(["bold", "italic", "underline", "link", "textStyle"]);
  const clean = (node: unknown, depth: number): RichNode | null => {
    if (!node || typeof node !== "object" || depth > 12) return null;
    const input = node as Record<string, unknown>;
    const type = input.type as RichNode["type"];
    if (!nodeTypes.has(type)) return null;
    const out: RichNode = { type };
    if (type === "text") {
      if (typeof input.text !== "string" || !input.text) return null;
      out.text = input.text;
      const marks = (Array.isArray(input.marks) ? input.marks : []).flatMap((mark): RichMark[] => {
        const markInput = (mark ?? {}) as Record<string, unknown>;
        const markType = markInput.type as RichMark["type"];
        if (!markTypes.has(markType)) return [];
        const attrs = (markInput.attrs ?? {}) as Record<string, unknown>;
        if (markType === "link") {
          const href = typeof attrs.href === "string" ? attrs.href.trim() : "";
          // Web, email and phone links only.
          return /^(https?:\/\/|mailto:|tel:)/i.test(href) ? [{ type: "link", attrs: { href } }] : [];
        }
        if (markType === "textStyle") return isColour(attrs.color) && attrs.color ? [{ type: "textStyle", attrs: { color: attrs.color } }] : [];
        return [{ type: markType }];
      });
      if (marks.length) out.marks = marks;
      return out;
    }
    const attrs = (input.attrs ?? {}) as Record<string, unknown>;
    if (type === "heading") out.attrs = { level: [1, 2, 3].includes(Number(attrs.level)) ? Number(attrs.level) : 2 };
    if (type === "placeholder") {
      if (typeof attrs.name !== "string" || !/^[a-z][a-z0-9_]*(\|[^{}]*)?$/.test(attrs.name)) return null;
      return { type, attrs: { name: attrs.name } };
    }
    if ((type === "paragraph" || type === "heading") && ["left", "center", "right"].includes(attrs.textAlign as string)) out.attrs = { ...out.attrs, textAlign: attrs.textAlign as string };
    if (type === "hardBreak") return out;
    const content = (Array.isArray(input.content) ? input.content : []).map((child) => clean(child, depth + 1)).filter((child): child is RichNode => !!child);
    if (content.length) out.content = content;
    return out;
  };
  const cleaned = clean(value, 0);
  return cleaned?.type === "doc" ? (cleaned as RichDoc) : { type: "doc", content: [{ type: "paragraph" }] };
}

/** Rich text from plain text (one paragraph per line), for starters. */
export function richFromText(text: string): RichDoc {
  return {
    type: "doc",
    content: text.split("\n").map((line) => ({ type: "paragraph" as const, ...(line ? { content: [{ type: "text" as const, text: line }] } : {}) })),
  };
}

/** One value checked against its field: kept when it fits, otherwise the default. */
export function cleanValue(field: FieldDef, value: unknown): unknown {
  switch (field.kind) {
    case "select":
      return typeof value === "string" && field.choices.some((choice) => choice.value === value) ? value : field.default;
    case "multi":
      return Array.isArray(value) ? field.choices.map((choice) => choice.value).filter((choice) => value.includes(choice)) : field.default;
    case "toggle":
      return typeof value === "boolean" ? value : field.default;
    case "number": {
      const number = typeof value === "number" ? value : Number.NaN;
      return Number.isFinite(number) ? Math.min(field.max, Math.max(field.min, number)) : field.default;
    }
    case "text":
      return typeof value === "string" ? (field.multiline ? value : value.replace(/[\r\n]+/g, " ")) : field.default;
    case "richtext":
      return value === undefined ? field.default : cleanRich(value);
    case "color":
      return isColour(value) ? value : field.default;
    case "image":
      return typeof value === "string" && (value === "" || value === "logo" || /^[0-9a-f-]{36}$/i.test(value)) ? value : field.default;
  }
}

/** Values checked against their fields; anything not declared is dropped. */
export function cleanFields(fields: FieldDef[], values: unknown): FieldValues {
  const input = (values && typeof values === "object" ? values : {}) as Record<string, unknown>;
  const out: FieldValues = {};
  for (const field of fields) out[field.key] = cleanValue(field, input[field.key]);
  return out;
}

/** What the content checker needs to know about each element type. */
export interface ElementShape {
  type: string;
  fields: FieldDef[];
  styleGroups: StyleGroup[];
  slots?: (options: FieldValues) => number;
  single?: boolean;
}

const NAME = /^[a-z][a-z0-9_]*$/;

export function defaultContent(): TemplateContent {
  return {
    page: { size: "A4", orientation: "portrait", margins: "normal", background: "", art: [] },
    defaults: { fontFamily: "theme", fontSize: "base", textColor: "", accentColor: "", contentWidth: "full" },
    footer: { text: "", pageNumbers: true },
    body: [],
  };
}

/**
 * The whole template checked: page settings from their lists, every element
 * a known type with its options and style cleaned, children the right
 * shape, ids unique. Unknown element types are dropped (a Block's element
 * after it's gone stays saved in older versions, not in new ones).
 */
export function cleanContent(input: unknown, shapes: ElementShape[]): TemplateContent {
  const byType = new Map(shapes.map((shape) => [shape.type, shape]));
  const base = defaultContent();
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, Record<string, unknown>>;
  const pick = <T extends string>(value: unknown, list: Choice[], fallback: T): T => (list.some((choice) => choice.value === value) ? (value as T) : fallback);
  const page = raw.page ?? {};
  const defaults = raw.defaults ?? {};
  const footer = raw.footer ?? {};
  const seenIds = new Set<string>();
  const seenSingles = new Set<string>();

  const cleanNodes = (nodes: unknown, depth: number): ElementNode[] => {
    if (!Array.isArray(nodes) || depth > 4) return [];
    return nodes.flatMap((node): ElementNode[] => {
      if (!node || typeof node !== "object") return [];
      const element = node as Record<string, unknown>;
      const shape = byType.get(element.type as string);
      if (!shape) return [];
      if (shape.single && seenSingles.has(shape.type)) return [];
      if (shape.single) seenSingles.add(shape.type);
      let id = typeof element.id === "string" && /^[\w-]{1,64}$/.test(element.id) ? element.id : newId();
      while (seenIds.has(id)) id = newId();
      seenIds.add(id);
      const options = cleanFields(shape.fields, element.options);
      const out: ElementNode = {
        id,
        type: shape.type,
        options,
        style: cleanFields(styleFieldsFor(shape.styleGroups), element.style),
        showWhen: typeof element.showWhen === "string" && NAME.test(element.showWhen) ? element.showWhen : null,
        showIn: element.showIn === "pdf" || element.showIn === "online" ? element.showIn : "both",
      };
      if (shape.slots) {
        const count = shape.slots(options);
        const children = Array.isArray(element.children) ? element.children : [];
        out.children = Array.from({ length: count }, (_unused, index) => cleanNodes(children[index], depth + 1));
      }
      return [out];
    });
  };

  return {
    page: {
      size: pick(page.size, PAGE_FIELDS.size, base.page.size),
      orientation: pick(page.orientation, PAGE_FIELDS.orientation, base.page.orientation),
      margins: pick(page.margins, PAGE_FIELDS.margins, base.page.margins),
      background: isColour(page.background) ? page.background : "",
      art: cleanArt(page.art),
    },
    defaults: {
      fontFamily: pick(defaults.fontFamily, FONTS, "theme"),
      fontSize: pick(defaults.fontSize, FONT_SIZES, "base"),
      textColor: isColour(defaults.textColor) ? defaults.textColor : "",
      accentColor: isColour(defaults.accentColor) ? defaults.accentColor : "",
      contentWidth: pick(defaults.contentWidth, PAGE_FIELDS.contentWidth, "full"),
    },
    footer: {
      text: typeof footer.text === "string" ? footer.text.replace(/[\r\n]+/g, " ") : "",
      pageNumbers: typeof footer.pageNumbers === "boolean" ? footer.pageNumbers : true,
    },
    body: cleanNodes(raw.body, 0),
  };
}

/** Every element in the template, children included, with where it sits. */
export function walk(nodes: ElementNode[], visit: (node: ElementNode) => void): void {
  for (const node of nodes) {
    visit(node);
    for (const slot of node.children ?? []) walk(slot, visit);
  }
}

/** Every bit of text in the template where placeholders can be typed. */
export function textsIn(content: TemplateContent, shapes: ElementShape[]): string[] {
  const byType = new Map(shapes.map((shape) => [shape.type, shape]));
  const texts: string[] = [content.footer.text];
  const fromRich = (node: RichNode) => {
    if (node.type === "placeholder" && node.attrs?.name) texts.push(`{${node.attrs.name}}`);
    if (node.text) texts.push(node.text);
    for (const child of node.content ?? []) fromRich(child);
  };
  walk(content.body, (node) => {
    if (node.showWhen) texts.push(`{${node.showWhen}}`);
    for (const field of byType.get(node.type)?.fields ?? []) {
      const value = node.options[field.key];
      if (field.kind === "text" && typeof value === "string") texts.push(value);
      if (field.kind === "richtext" && value) fromRich(value as RichNode);
    }
  });
  return texts;
}

let counter = 0;
/** A short id for a new element. */
export function newId(): string {
  counter = (counter + 1) % 1_000_000;
  return `el-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** A new element of a type with its defaults. */
export function newElement(shape: ElementShape, options: FieldValues = {}, style: FieldValues = {}): ElementNode {
  const cleanOptions = cleanFields(shape.fields, options);
  return {
    id: newId(),
    type: shape.type,
    options: cleanOptions,
    style: cleanFields(styleFieldsFor(shape.styleGroups), style),
    showWhen: null,
    showIn: "both",
    ...(shape.slots ? { children: Array.from({ length: shape.slots(cleanOptions) }, () => []) } : {}),
  };
}
