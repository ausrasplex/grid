// Fonts for templates (docs/templates-block.md "Fonts"), shared by every
// business on the server:
//
//   Default     the fonts in the Docker image, and any font file put in
//               Grid's fonts folder (FONTS_ROOT: appdata/grid/fonts)
//   Downloaded  Google Fonts someone picked, kept in the files folder
//               (fonts/google/<family>/), so they're backed up and PDFs
//               never fetch anything
//   Google      the rest of Google's list, downloaded when picked
//
// Rules (what a font value is, which files to keep) are in fonts-rules.ts.

import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import * as fontkit from "fontkit";
import { badRequest, conflict, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, cacheRoot, db, filesRoot } from "@grid/db";
import {
  BUILT_IN_FONTS,
  FONT_STACKS,
  FONT_TYPES,
  familySlug,
  fontExtension,
  fontFaceCss,
  fontsUsed,
  googleCssAddress,
  googleFontValue,
  googleStyles,
  isFontFile,
  isGoodFamilyName,
  parseFontFaces,
  parseFontValue,
  pickFaces,
  styleFromNames,
  type EmbeddedFace,
  type FaceStyle,
} from "./fonts-rules";
import type { RenderFonts, TemplateContent } from "./types";

const MOD = "templates";

/** Grid's fonts folder: fonts put here show under Default. */
export function fontsFolder(): string {
  // Outside the app (Unraid appdata), so the build shouldn't trace it.
  return path.resolve(/*turbopackIgnore: true*/ process.env.FONTS_ROOT || "./data/fonts");
}

interface StoredFace extends FaceStyle {
  /** Relative to the files folder (downloaded) or the fonts folder (folder fonts). */
  file: string;
}

const facesOf = (value: unknown): StoredFace[] =>
  Array.isArray(value)
    ? value.flatMap((face) =>
        face && typeof face === "object" && typeof (face as StoredFace).file === "string" && typeof (face as StoredFace).weight === "number"
          ? [{ weight: (face as StoredFace).weight, italic: !!(face as StoredFace).italic, file: (face as StoredFace).file }]
          : [],
      )
    : [];

/** Inside a folder, never above it. */
function inside(root: string, relative: string): string {
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep)) throw badRequest("Bad font file");
  return full;
}

// ---------------------------------------------------------------------
// The fonts folder
// ---------------------------------------------------------------------

export interface FolderFamily {
  family: string;
  faces: StoredFace[];
}

let folderCache: { at: number; families: FolderFamily[] } | null = null;

async function listFontFiles(root: string, relative = "", depth = 0): Promise<string[]> {
  if (depth > 3) return [];
  const entries = await fs.readdir(path.join(root, relative), { withFileTypes: true }).catch(() => []);
  const found: string[] = [];
  for (const entry of entries) {
    const child = path.join(relative, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith(".")) found.push(...(await listFontFiles(root, child, depth + 1)));
    else if (entry.isFile() && isFontFile(entry.name)) found.push(child);
  }
  return found;
}

/**
 * The families in the fonts folder, read from the files themselves (their
 * real names, weights and italics, not the file names). Read again at most
 * every 30 seconds, so a font dropped in shows up straight away.
 */
export async function folderFonts(): Promise<FolderFamily[]> {
  if (folderCache && Date.now() - folderCache.at < 30_000) return folderCache.families;
  const root = fontsFolder();
  const byFamily = new Map<string, StoredFace[]>();
  for (const file of await listFontFiles(root)) {
    try {
      const font = fontkit.create(await fs.readFile(path.join(root, file)));
      // A .ttc holds several fonts; take the first.
      const face = "fonts" in font ? (font as unknown as { fonts: fontkit.Font[] }).fonts[0]! : (font as fontkit.Font);
      const named = face as fontkit.Font & { getName?: (key: string) => string | null; "OS/2"?: { usWeightClass?: number } };
      const family = (named.getName?.("preferredFamily") || face.familyName || "").trim();
      if (!isGoodFamilyName(family)) continue;
      const subfamily = named.getName?.("preferredSubfamily") || face.subfamilyName || "";
      const style = styleFromNames(subfamily, named["OS/2"]?.usWeightClass, face.italicAngle);
      byFamily.set(family, [...(byFamily.get(family) ?? []), { ...style, file }]);
    } catch {
      // Not a font Grid can read: left out (Settings shows only what works).
    }
  }
  const families = [...byFamily.entries()].map(([family, faces]) => ({ family, faces })).sort((first, second) => first.family.localeCompare(second.family));
  folderCache = { at: Date.now(), families };
  return families;
}

// ---------------------------------------------------------------------
// Google's list
// ---------------------------------------------------------------------

export interface GoogleFamily {
  family: string;
  category: string;
  /** "400", "700i"… */
  styles: string[];
  popularity: number;
}

const LIST_DAYS = 7;
let listMemory: { at: number; families: GoogleFamily[] } | null = null;

/**
 * Google Fonts' list of families, kept in the cache for a week. When Google
 * can't be reached, the last list is used; with none, it's empty (Default
 * and Downloaded fonts still work).
 */
export async function googleFonts(): Promise<{ families: GoogleFamily[]; reachable: boolean }> {
  if (listMemory && Date.now() - listMemory.at < 60 * 60_000) return { families: listMemory.families, reachable: true };
  const cacheFile = cacheRoot("fonts", "google-list.json");
  const cached = await fs
    .readFile(cacheFile, "utf8")
    .then((text) => JSON.parse(text) as { at: number; families: GoogleFamily[] })
    .catch(() => null);
  if (cached && Date.now() - cached.at < LIST_DAYS * 86_400_000) {
    listMemory = cached;
    return { families: cached.families, reachable: true };
  }
  try {
    const response = await fetch("https://fonts.google.com/metadata/fonts", { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Google Fonts said ${response.status}`);
    const text = await response.text();
    const data = JSON.parse(text.slice(text.indexOf("{"))) as { familyMetadataList?: { family: string; category: string; fonts: Record<string, unknown>; popularity?: number; isOpenSource?: boolean }[] };
    const families = (data.familyMetadataList ?? [])
      .filter((item) => isGoodFamilyName(item.family) && item.isOpenSource !== false)
      .map((item) => ({ family: item.family, category: item.category, styles: Object.keys(item.fonts ?? {}), popularity: item.popularity ?? 99_999 }))
      .filter((item) => googleStyles(item.styles).length > 0)
      .sort((first, second) => first.popularity - second.popularity);
    const saved = { at: Date.now(), families };
    await fs.mkdir(path.dirname(cacheFile), { recursive: true });
    await fs.writeFile(cacheFile, JSON.stringify(saved));
    listMemory = saved;
    return { families, reachable: true };
  } catch (error) {
    console.error("[fonts] couldn't get Google Fonts' list", error);
    return { families: cached?.families ?? [], reachable: false };
  }
}

// ---------------------------------------------------------------------
// The font list for the editor
// ---------------------------------------------------------------------

export interface FontChoice {
  value: string;
  label: string;
  /** "Sans Serif"… (Google's group), or "Default" for built-in and folder fonts. */
  category: string;
  /** Where its preview comes from: the built-in CSS stack, or a file Grid serves. */
  stack: string;
  /** For downloaded fonts: can be removed (by people who can change templates). */
  id?: string;
  bytes?: number;
  /** Folder fonts: the file name, so it can be found in the folder. */
  files?: string[];
}

/** Default (built-in and folder) and Downloaded fonts. Google's list comes separately (it's long). */
export async function listFonts() {
  const [folder, downloaded] = await Promise.all([folderFonts(), db.downloadedFont.findMany({ orderBy: { family: "asc" } })]);
  const defaults: FontChoice[] = [
    ...BUILT_IN_FONTS.map((font) => ({ value: font.value, label: font.label, category: "Default", stack: FONT_STACKS[font.value]! })),
    ...folder.map((family) => ({ value: `folder:${family.family}`, label: family.family, category: "Default", stack: `"${family.family}", ${FONT_STACKS.sans}`, files: family.faces.map((face) => face.file) })),
  ];
  return {
    defaults,
    downloaded: downloaded.map((font) => ({ value: googleFontValue(font.family), label: font.family, category: font.category, stack: `"${font.family}", ${FONT_STACKS.sans}`, id: font.id, bytes: font.bytes })),
    folder: fontsFolderLabel(),
  };
}

/** Where to put fonts, as the person sees it (Unraid appdata, or the folder in development). */
function fontsFolderLabel() {
  return process.env.FONTS_ROOT === "/config/fonts" || !process.env.FONTS_ROOT ? "appdata/grid/fonts" : fontsFolder();
}

// ---------------------------------------------------------------------
// Downloading and removing
// ---------------------------------------------------------------------

/** Download a Google Font to the server (its regular, bold and italics). */
export async function downloadGoogleFont(ctx: RequestContext, family: string) {
  const companyId = requireCompany(ctx);
  const existing = await db.downloadedFont.findUnique({ where: { family } });
  if (existing) return { value: googleFontValue(existing.family), id: existing.id };
  const { families, reachable } = await googleFonts();
  const listed = families.find((item) => item.family === family);
  if (!listed) throw reachable ? notFound(`Google Fonts doesn't have "${family}"`) : badRequest("Grid can't reach Google Fonts right now. Fonts already downloaded still work.");

  const wanted = pickFaces(googleStyles(listed.styles));
  // Without a browser's details, Google sends plain .ttf files, one per style: just what PDFs need.
  const cssResponse = await fetch(googleCssAddress(family, wanted), { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!cssResponse?.ok) throw badRequest("Grid couldn't download that font from Google Fonts. Try again in a minute.");
  const found = pickFaces(parseFontFaces(await cssResponse.text()));
  if (!found.length) throw badRequest("Google Fonts didn't send any files for that font.");

  // Keys use "/" like every stored file (the stray-file sweep compares them).
  const folder = path.posix.join("fonts", "google", familySlug(family));
  const root = filesRoot();
  await fs.mkdir(inside(root, folder), { recursive: true });
  const faces: StoredFace[] = [];
  let bytes = 0;
  try {
    for (const face of found) {
      const response = await fetch(face.url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`Google Fonts said ${response.status}`);
      const data = Buffer.from(await response.arrayBuffer());
      fontkit.create(data); // Throws if it isn't a font.
      const extension = fontExtension(new URL(face.url).pathname) || "ttf";
      const file = path.posix.join(folder, `${face.weight}${face.italic ? "i" : ""}.${FONT_TYPES[extension] ? extension : "ttf"}`);
      await fs.writeFile(inside(root, file), data);
      faces.push({ weight: face.weight, italic: face.italic, file });
      bytes += data.length;
    }
  } catch (error) {
    await fs.rm(inside(root, folder), { recursive: true, force: true });
    console.error(`[fonts] downloading ${family} failed`, error);
    throw badRequest("Grid couldn't download that font from Google Fonts. Try again in a minute.");
  }

  const font = await db.$transaction(async (tx) => {
    const created = await tx.downloadedFont.create({ data: { family, category: listed.category, faces: faces as never, bytes, downloadedById: ctx.userId, downloadedForCompanyId: companyId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "DownloadedFont", entityId: created.id, action: "downloaded", diff: { family, styles: faces.length, bytes } });
    return created;
  });
  return { value: googleFontValue(font.family), id: font.id };
}

/** Templates (in every business on the server) whose saved version or unsaved changes use a font. */
async function templatesUsing(value: string) {
  const templates = await db.docTemplate.findMany({
    where: { deletedAt: null },
    select: { id: true, companyId: true, name: true, draftContent: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } },
  });
  const uses = (content: unknown) => {
    try {
      return fontsUsed(content as TemplateContent).includes(value);
    } catch {
      return false;
    }
  };
  return templates.filter((template) => uses(template.draftContent ?? { defaults: { fontFamily: "" }, body: [] }) || uses(template.versions[0]?.content ?? { defaults: { fontFamily: "" }, body: [] }));
}

/** Remove a downloaded font, only when no template on the server uses it. */
export async function removeDownloadedFont(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const font = await db.downloadedFont.findUnique({ where: { id } });
  if (!font) throw notFound("That font isn't downloaded");
  const using = await templatesUsing(googleFontValue(font.family));
  if (using.length) {
    const ours = using.filter((template) => template.companyId === companyId).map((template) => template.name);
    const others = using.length - ours.length;
    const parts = [ours.length ? `${ours.join(", ")}` : null, others ? `${others} template${others === 1 ? "" : "s"} in other businesses on this server` : null].filter(Boolean);
    throw conflict(`${font.family} is still used by ${parts.join(" and ")}. Change ${using.length === 1 ? "its" : "their"} font first.`);
  }
  await db.$transaction(async (tx) => {
    await tx.downloadedFont.delete({ where: { id } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "DownloadedFont", entityId: id, action: "removed", diff: { family: font.family } });
  });
  const root = filesRoot();
  await fs.rm(inside(root, path.posix.join("fonts", "google", familySlug(font.family))), { recursive: true, force: true });
  return { removed: font.family };
}

// ---------------------------------------------------------------------
// Drawing with them
// ---------------------------------------------------------------------

async function facesFor(value: string): Promise<{ family: string; category: string; root: string; faces: StoredFace[] } | null> {
  const parsed = parseFontValue(value);
  if (!parsed || parsed.source === "built-in") return null;
  if (parsed.source === "google") {
    const font = await db.downloadedFont.findUnique({ where: { family: parsed.family } });
    return font ? { family: font.family, category: font.category, root: filesRoot(), faces: facesOf(font.faces) } : null;
  }
  const family = (await folderFonts()).find((item) => item.family === parsed.family);
  return family ? { family: family.family, category: "Sans Serif", root: fontsFolder(), faces: pickFaces(family.faces) } : null;
}

const fileMemory = new Map<string, string>();

async function dataAddress(root: string, file: string): Promise<string | null> {
  const full = inside(root, file);
  const remembered = fileMemory.get(full);
  if (remembered) return remembered;
  const data = await fs.readFile(full).catch(() => null);
  if (!data) return null;
  const address = `data:${FONT_TYPES[fontExtension(file)]?.mime ?? "font/ttf"};base64,${data.toString("base64")}`;
  if (fileMemory.size > 40) fileMemory.clear();
  fileMemory.set(full, address);
  return address;
}

/**
 * The custom fonts a template uses, ready to draw: @font-face rules with the
 * files inside them (PDFs and previews), Google's style sheets (emails) and
 * each font's kind for its fallback. A font that's gone falls back quietly.
 */
export async function renderFonts(content: TemplateContent, options: { preview?: boolean; email?: boolean } = {}): Promise<RenderFonts> {
  const css: string[] = [];
  const links: string[] = [];
  const categories: Record<string, string> = {};
  for (const value of fontsUsed(content)) {
    const found = await facesFor(value).catch(() => null);
    if (!found) continue;
    categories[value] = found.category;
    if (value.startsWith("google:")) links.push(`${googleCssAddress(found.family, found.faces)}&display=swap`);
    // A sent email can't carry font files (email apps ignore them): only Google's link above.
    if (options.email && !options.preview) continue;
    const embedded: EmbeddedFace[] = [];
    for (const face of found.faces) {
      // The editor's preview fetches each file from Grid (cached by the browser); PDFs carry them.
      const source = options.preview
        ? `"/api/templates/fonts/preview?font=${encodeURIComponent(value)}&weight=${face.weight}&italic=${face.italic ? 1 : 0}"`
        : await dataAddress(found.root, face.file).catch(() => null);
      if (source) embedded.push({ weight: face.weight, italic: face.italic, source, format: FONT_TYPES[fontExtension(face.file)]?.format ?? "truetype" });
    }
    css.push(fontFaceCss(found.family, embedded));
  }
  return { css: css.join("\n"), links, categories };
}

/** One font file for the editor: its regular style, or the one asked for (the preview's bold and italics). */
export async function fontPreviewFile(value: string, style?: FaceStyle): Promise<Response> {
  const found = await facesFor(value);
  const exact = style ? found?.faces.find((face) => face.weight === style.weight && face.italic === style.italic) : undefined;
  const face = exact ?? (found ? (pickFaces(found.faces)[0] ?? found.faces[0]) : undefined);
  if (!found || !face) throw notFound("That font isn't on the server");
  const data = await fs.readFile(inside(found.root, face.file)).catch(() => null);
  if (!data) throw notFound("That font's file has gone");
  return new Response(new Uint8Array(data), {
    headers: { "content-type": FONT_TYPES[fontExtension(face.file)]?.mime ?? "font/ttf", "cache-control": "private, max-age=86400" },
  });
}


