// Fonts for templates (docs/templates-block.md "Fonts"): which font a
// template asks for, the CSS that draws it, and choosing which files of a
// family to keep. Three kinds of font, all chosen the same way:
//
//   "sans", "serif"…      Default: the fonts in the Docker image
//   "folder:Trebuchet MS" Default: a file put in Grid's fonts folder (appdata/grid/fonts)
//   "google:Roboto"       Downloaded from Google Fonts to the server (or still to download)
//
// Pure, so the editor, the server and the tests all use it.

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

export const BUILT_IN_FONTS: { value: string; label: string }[] = [
  { value: "theme", label: "Business font" },
  { value: "sans", label: "Sans" },
  { value: "serif", label: "Serif" },
  { value: "noto-sans", label: "Noto Sans" },
  { value: "noto-serif", label: "Noto Serif" },
  { value: "dejavu", label: "DejaVu Sans" },
  { value: "mono", label: "Mono" },
];

/** Google Fonts' groups, and the built-in font a family falls back to. */
export const FONT_CATEGORIES = ["Sans Serif", "Serif", "Display", "Handwriting", "Monospace"] as const;
const FALLBACK: Record<string, string> = {
  "Sans Serif": FONT_STACKS.sans!,
  Serif: FONT_STACKS.serif!,
  Monospace: FONT_STACKS.mono!,
};

/** A family name safe to put in CSS and a file path: letters, numbers, spaces and - _ . & */
const FAMILY = /^[A-Za-z0-9][A-Za-z0-9 _.&-]{0,99}$/;

export type FontSource = "built-in" | "folder" | "google";

export function parseFontValue(value: unknown): { source: FontSource; family: string } | null {
  if (typeof value !== "string") return null;
  if (FONT_STACKS[value]) return { source: "built-in", family: value };
  const match = /^(folder|google):(.+)$/.exec(value);
  if (!match || !FAMILY.test(match[2]!) || match[2] !== match[2]!.trim()) return null;
  return { source: match[1] as FontSource, family: match[2]! };
}

export const isFontValue = (value: unknown): value is string => parseFontValue(value) !== null;
export const googleFontValue = (family: string) => `google:${family}`;
export const folderFontValue = (family: string) => `folder:${family}`;
export const isGoodFamilyName = (family: string) => FAMILY.test(family) && family === family.trim();

/** What the editor shows for a font: "Roboto", "Business font". */
export function fontLabel(value: string): string {
  const parsed = parseFontValue(value);
  if (!parsed) return "Business font";
  if (parsed.source === "built-in") return BUILT_IN_FONTS.find((font) => font.value === value)?.label ?? value;
  return parsed.family;
}

/**
 * The CSS font-family for a font. `categories` says which kind each
 * custom family is ("Serif"…), for a sensible fallback while it loads or
 * if its file has gone.
 */
export function fontStack(value: unknown, categories: Record<string, string> = {}): string {
  const parsed = parseFontValue(value);
  if (!parsed) return FONT_STACKS.theme!;
  if (parsed.source === "built-in") return FONT_STACKS[parsed.family]!;
  const fallback = FALLBACK[categories[value as string] ?? ""] ?? FONT_STACKS.sans!;
  return `"${parsed.family}", ${fallback}`;
}

/** Every font a template uses: its own, and each element's. */
export function fontsUsed(content: { defaults: { fontFamily: string }; body: { style?: Record<string, unknown>; children?: unknown[][] }[] }): string[] {
  const found = new Set<string>([content.defaults.fontFamily]);
  const walk = (nodes: unknown[]) => {
    for (const node of nodes as { style?: Record<string, unknown>; children?: unknown[][] }[]) {
      if (isFontValue(node.style?.fontFamily)) found.add(node.style.fontFamily as string);
      for (const slot of node.children ?? []) walk(slot);
    }
  };
  walk(content.body);
  return [...found].filter(isFontValue);
}

// ---------------------------------------------------------------------
// Which files of a family
// ---------------------------------------------------------------------

export interface FaceStyle {
  weight: number;
  italic: boolean;
}

/** Google's style names ("400", "700i") as weights. */
export function googleStyles(keys: string[]): FaceStyle[] {
  return keys.flatMap((key) => {
    const match = /^(\d{3})(i?)$/.exec(key);
    return match ? [{ weight: Number(match[1]), italic: match[2] === "i" }] : [];
  });
}

const nearest = (faces: FaceStyle[], weight: number) => [...faces].sort((first, second) => Math.abs(first.weight - weight) - Math.abs(second.weight - weight) || first.weight - second.weight)[0];

/**
 * The faces worth keeping from a family: regular, bold, italic and bold
 * italic (what text in a template can ask for), each the closest there is.
 * Bold is only kept when it's really heavier (600 or more).
 */
export function pickFaces<T extends FaceStyle>(faces: T[]): T[] {
  const upright = faces.filter((face) => !face.italic);
  const italic = faces.filter((face) => face.italic);
  const picked: T[] = [];
  const regular = nearest(upright.length ? upright : italic, 400) as T | undefined;
  if (!regular) return [];
  picked.push(regular);
  const bold = upright.filter((face) => face.weight >= 600);
  if (bold.length) picked.push(nearest(bold, 700) as T);
  if (upright.length && italic.length) {
    picked.push(nearest(italic.filter((face) => face.weight < 600).length ? italic.filter((face) => face.weight < 600) : italic, 400) as T);
    const boldItalic = italic.filter((face) => face.weight >= 600);
    if (boldItalic.length) picked.push(nearest(boldItalic, 700) as T);
  }
  return picked.filter((face, index) => picked.indexOf(face) === index);
}

/** The Google Fonts address for those faces: plain .ttf files, one per style. */
export function googleCssAddress(family: string, faces: FaceStyle[]): string {
  const name = encodeURIComponent(family).replace(/%20/g, "+");
  const hasItalic = faces.some((face) => face.italic);
  const tuples = [...faces]
    .sort((first, second) => Number(first.italic) - Number(second.italic) || first.weight - second.weight)
    .map((face) => (hasItalic ? `${face.italic ? 1 : 0},${face.weight}` : String(face.weight)));
  return `https://fonts.googleapis.com/css2?family=${name}:${hasItalic ? "ital," : ""}wght@${tuples.join(";")}`;
}

export interface FoundFace extends FaceStyle {
  url: string;
}

/** The font files in Google's CSS, only from Google's own font server. */
export function parseFontFaces(css: string): FoundFace[] {
  const faces: FoundFace[] = [];
  for (const block of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const body = block[1]!;
    const url = /src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+)\)/.exec(body)?.[1];
    const weight = Number(/font-weight:\s*(\d{3})/.exec(body)?.[1]);
    if (!url || !Number.isFinite(weight)) continue;
    faces.push({ url, weight, italic: /font-style:\s*italic/.test(body) });
  }
  return faces;
}

// ---------------------------------------------------------------------
// Font files
// ---------------------------------------------------------------------

export const FONT_TYPES: Record<string, { format: string; mime: string }> = {
  ttf: { format: "truetype", mime: "font/ttf" },
  otf: { format: "opentype", mime: "font/otf" },
  woff: { format: "woff", mime: "font/woff" },
  woff2: { format: "woff2", mime: "font/woff2" },
};

export const fontExtension = (fileName: string) => fileName.toLowerCase().split(".").pop() ?? "";
export const isFontFile = (fileName: string) => !!FONT_TYPES[fontExtension(fileName)] && !fileName.startsWith(".");

/** A folder name for a family: "Open Sans" → "open-sans". */
export const familySlug = (family: string) =>
  family
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "font";

export interface EmbeddedFace extends FaceStyle {
  /** A data: address, or a web address (emails). */
  source: string;
  format: string;
}

/** @font-face rules for a family. */
export function fontFaceCss(family: string, faces: EmbeddedFace[]): string {
  return faces
    .map((face) => `@font-face { font-family: "${family}"; font-style: ${face.italic ? "italic" : "normal"}; font-weight: ${face.weight}; src: url(${face.source}) format("${face.format}"); }`)
    .join("\n");
}

/** Weight and italic from a font's own details (a file in the fonts folder). */
export function styleFromNames(subfamily: string, weightClass: number | undefined, italicAngle: number | undefined): FaceStyle {
  const words = subfamily.toLowerCase();
  const named = /thin|hairline/.test(words)
    ? 100
    : /extra ?light|ultra ?light/.test(words)
      ? 200
      : /light/.test(words)
        ? 300
        : /medium/.test(words)
          ? 500
          : /semi ?bold|demi ?bold/.test(words)
            ? 600
            : /extra ?bold|ultra ?bold/.test(words)
              ? 800
              : /black|heavy/.test(words)
                ? 900
                : /bold/.test(words)
                  ? 700
                  : 400;
  const weight = weightClass && weightClass >= 100 && weightClass <= 1000 ? Math.round(weightClass / 100) * 100 : named;
  return { weight: Math.min(900, weight), italic: /italic|oblique/.test(words) || (!!italicAngle && italicAngle !== 0) };
}
