// Page art (docs/templates-block.md "Page art"): pictures and shapes on the
// page itself, out to the edge of the paper: waves across the top, a band
// down the side, a picture behind everything. Pure, so it's unit-tested and
// the editor can use the same lists.
//
// On the PDF it's drawn on its own see-through page and laid under (or
// over) each page of the document (render.ts), because Chromium clips the
// document to the inside of the margins. In the HTML preview it's drawn
// straight into the page, roughly where it lands.

import type { Choice, PageArt } from "./types.ts";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));

export const ART_FIELDS = {
  kind: choices(["wave", "Wave"], ["waves", "Two waves"], ["curve", "Curve"], ["slant", "Slant"], ["picture", "Your picture"]),
  place: choices(["top", "Top"], ["bottom", "Bottom"], ["left", "Left side"], ["right", "Right side"], ["full", "Whole page (behind)"]),
  pages: choices(["all", "Every page"], ["first", "First page"], ["notFirst", "Every page but the first"], ["last", "Last page"]),
  fit: choices(["stretch", "Stretch to fit"], ["cover", "Fill and crop"], ["contain", "Whole picture"]),
  flip: choices(["none", "No"], ["horizontal", "Left to right"], ["vertical", "Upside down"], ["both", "Both"]),
  layer: choices(["behind", "Behind the content"], ["front", "In front of the content"]),
};

export const MAX_ART = 8;

const pick = (value: unknown, list: Choice[], fallback: string) => (list.some((choice) => choice.value === value) ? (value as string) : fallback);
const HEX = /^#[0-9a-f]{6}$/i;
const THEME = new Set(["theme:accent", "theme:text", "theme:muted", "theme:white", "theme:light"]);
const colourOr = (value: unknown, fallback: string) => (typeof value === "string" && (HEX.test(value) || THEME.has(value)) ? value : fallback);
const number = (value: unknown, min: number, max: number, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback);

/** A new piece of art: a wave across the top in the accent colour. */
export function newArt(id: string, overrides: Partial<PageArt> = {}): PageArt {
  return { id, kind: "wave", image: "", colour: "theme:accent", colour2: "theme:light", place: "top", pages: "all", size: 30, fit: "stretch", flip: "none", opacity: 100, layer: "behind", keepClear: true, ...overrides };
}

/** The template's art, checked: known choices, sizes in range, at most MAX_ART. */
export function cleanArt(input: unknown): PageArt[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  return input.slice(0, MAX_ART).flatMap((raw, index): PageArt[] => {
    if (!raw || typeof raw !== "object") return [];
    const art = raw as Record<string, unknown>;
    let id = typeof art.id === "string" && /^[\w-]{1,64}$/.test(art.id) ? art.id : `art-${index}`;
    while (seen.has(id)) id = `${id}-${index}`;
    seen.add(id);
    const kind = pick(art.kind, ART_FIELDS.kind, "wave");
    const image = kind === "picture" && typeof art.image === "string" && (art.image === "logo" || /^[0-9a-f-]{36}$/i.test(art.image)) ? art.image : "";
    return [
      {
        id,
        kind,
        image,
        colour: colourOr(art.colour, "theme:accent"),
        colour2: colourOr(art.colour2, "theme:light"),
        place: pick(art.place, ART_FIELDS.place, "top"),
        pages: pick(art.pages, ART_FIELDS.pages, "all"),
        size: number(art.size, 3, 150, 30),
        fit: pick(art.fit, ART_FIELDS.fit, "stretch"),
        flip: pick(art.flip, ART_FIELDS.flip, "none"),
        opacity: number(art.opacity, 10, 100, 100),
        layer: pick(art.layer, ART_FIELDS.layer, "behind"),
        keepClear: typeof art.keepClear === "boolean" ? art.keepClear : true,
      },
    ];
  });
}

/** Does this art go on page `index` (from 0) of `count`? */
export function artOnPage(art: Pick<PageArt, "pages">, index: number, count: number): boolean {
  if (art.pages === "first") return index === 0;
  if (art.pages === "notFirst") return index > 0;
  if (art.pages === "last") return index === count - 1;
  return true;
}

/**
 * The page margins with room made for art that keeps text clear: a 30 mm
 * wave across the top makes the top margin at least 34 mm, on every page
 * (Chromium has one set of margins for the whole document).
 */
export function marginsWithArt(margins: [number, number, number, number], art: PageArt[]): [number, number, number, number] {
  const [top, right, bottom, left] = margins;
  const need = (place: string) => Math.max(0, ...art.filter((piece) => piece.keepClear && piece.place === place).map((piece) => piece.size + 4));
  return [Math.max(top, need("top")), Math.max(right, need("right")), Math.max(bottom, need("bottom")), Math.max(left, need("left"))];
}

/** Paper size in mm, the way up it's printed. */
export function pageSizeMm(size: string, orientation: string): { width: number; height: number } {
  const [width, height] = size === "Letter" ? [215.9, 279.4] : [210, 297];
  return orientation === "landscape" ? { width: height, height: width } : { width, height };
}

// ---------------------------------------------------------------------
// The shapes, drawn in code (no upload needed). Each is drawn as a band
// along the top edge (x across 0–1000, y down 0–100, the edge at y = 0),
// then turned for the edge it's on, so a wave always hangs off its edge.
// ---------------------------------------------------------------------

type Point = [number, number];
type Segment = { move: Point } | { line: Point } | { curve: [Point, Point, Point] };

const SHAPES: Record<string, { paths: { segments: Segment[]; back?: boolean }[] }> = {
  wave: {
    paths: [
      {
        segments: [{ move: [0, 0] }, { line: [1000, 0] }, { line: [1000, 62] }, { curve: [[820, 100], [640, 28], [470, 58]] }, { curve: [[300, 88], [140, 96], [0, 54]] }],
      },
    ],
  },
  waves: {
    paths: [
      { back: true, segments: [{ move: [0, 0] }, { line: [1000, 0] }, { line: [1000, 82] }, { curve: [[780, 58], [600, 104], [420, 80]] }, { curve: [[250, 58], [110, 100], [0, 78]] }] },
      { segments: [{ move: [0, 0] }, { line: [1000, 0] }, { line: [1000, 50] }, { curve: [[840, 86], [660, 22], [500, 48]] }, { curve: [[330, 76], [160, 84], [0, 44]] }] },
    ],
  },
  curve: {
    paths: [{ segments: [{ move: [0, 0] }, { line: [1000, 0] }, { line: [1000, 36] }, { curve: [[700, 112], [300, 112], [0, 36]] }] }],
  },
  slant: {
    paths: [{ segments: [{ move: [0, 0] }, { line: [1000, 0] }, { line: [1000, 34] }, { line: [0, 100] }] }],
  },
};

/** A shape's path for an edge, as SVG path data and its viewBox size. */
function shapePaths(kind: string, place: string): { viewBox: [number, number]; paths: { d: string; back: boolean }[] } {
  const shape = SHAPES[kind] ?? SHAPES.wave!;
  const sideways = place === "left" || place === "right";
  const turn = ([across, down]: Point): Point => {
    if (place === "bottom") return [across, 100 - down];
    if (place === "left") return [down, across];
    if (place === "right") return [100 - down, across];
    return [across, down];
  };
  const text = (point: Point) => turn(point).map((value) => Math.round(value * 10) / 10).join(" ");
  return {
    viewBox: sideways ? [100, 1000] : [1000, 100],
    paths: shape.paths.map((path) => ({
      back: !!path.back,
      d:
        path.segments
          .map((segment) => ("move" in segment ? `M${text(segment.move)}` : "line" in segment ? `L${text(segment.line)}` : `C${segment.curve.map(text).join(" ")}`))
          .join(" ") + " Z",
    })),
  };
}

/** A shape as an SVG data: URL, stretched to whatever box it's put in. */
export function shapeDataUrl(kind: string, place: string, colour: string, colour2: string): string {
  const { viewBox, paths } = shapePaths(kind, place);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBox[0]} ${viewBox[1]}" preserveAspectRatio="none">` +
    paths.map((path) => `<path d="${path.d}" fill="${path.back ? colour2 : colour}"/>`).join("") +
    "</svg>";
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/**
 * An uploaded SVG fitted the way the art asks. An SVG keeps its own shape
 * whatever box it's put in (object-fit doesn't stretch it), so a wave from
 * a website only spans the page once its preserveAspectRatio is set.
 * Anything that isn't an SVG data: URL comes back as it was.
 */
export function fitSvg(dataUrl: string, fit: string, place: string): string {
  const match = /^data:image\/svg\+xml;base64,(.+)$/.exec(dataUrl);
  if (!match) return dataUrl;
  const x = place === "left" ? "xMin" : place === "right" ? "xMax" : "xMid";
  const y = place === "top" ? "YMin" : place === "bottom" ? "YMax" : "YMid";
  const ratio = fit === "cover" ? `${x}${y} slice` : fit === "contain" ? `${x}${y} meet` : "none";
  const svg = Buffer.from(match[1]!, "base64").toString("utf8");
  const fitted = svg.replace(/<svg\b([^>]*)>/i, (_tag, attributes: string) => `<svg${attributes.replace(/\s(preserveAspectRatio|width|height)\s*=\s*(["'])[^"']*\2/gi, "")} preserveAspectRatio="${ratio}" width="100%" height="100%">`);
  return `data:image/svg+xml;base64,${Buffer.from(fitted).toString("base64")}`;
}

/** Art ready to draw: its picture as a data: URL. */
export interface DrawnArt {
  id: string;
  src: string;
  place: string;
  pages: string;
  size: number;
  fit: string;
  flip: string;
  opacity: number;
  layer: string;
}

/** CSS for one piece of art, absolutely placed in a box the size of the page (or the preview's page). */
export function artStyle(art: DrawnArt): string {
  const box =
    art.place === "top"
      ? `top:0;left:0;width:100%;height:${art.size}mm;`
      : art.place === "bottom"
        ? `bottom:0;left:0;width:100%;height:${art.size}mm;`
        : art.place === "left"
          ? `top:0;left:0;height:100%;width:${art.size}mm;`
          : art.place === "right"
            ? `top:0;right:0;height:100%;width:${art.size}mm;`
            : "top:0;left:0;width:100%;height:100%;";
  const flip = art.flip === "horizontal" ? "scaleX(-1)" : art.flip === "vertical" ? "scaleY(-1)" : art.flip === "both" ? "scale(-1,-1)" : "none";
  const fit = art.fit === "cover" ? "cover" : art.fit === "contain" ? "contain" : "fill";
  // A whole picture sits against its edge (a logo top-right stays at the top).
  const position = art.place === "bottom" ? "center bottom" : art.place === "left" ? "left center" : art.place === "right" ? "right center" : art.place === "top" ? "center top" : "center";
  return `position:absolute;${box}object-fit:${fit};object-position:${position};transform:${flip};opacity:${art.opacity / 100};display:block;`;
}

const escape = (text: string) => text.replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]!);

/** The <img> tags for some art (src is always a data: URL made by Grid). */
export function artImages(art: DrawnArt[]): string {
  return art.map((piece) => `<img alt="" src="${escape(piece.src)}" style="${artStyle(piece)}">`).join("");
}

/** One see-through page with this art on it, for laying under or over a PDF page. */
export function artPageHtml(art: DrawnArt[], page: { width: number; height: number }): string {
  return (
    "<!doctype html><html><head><meta charset=\"utf-8\"><style>" +
    `@page{size:${page.width}mm ${page.height}mm;margin:0}html,body{margin:0;padding:0;background:transparent}` +
    `.page{position:relative;width:${page.width}mm;height:${page.height}mm;overflow:hidden}` +
    `</style></head><body><div class="page">${artImages(art)}</div></body></html>`
  );
}
