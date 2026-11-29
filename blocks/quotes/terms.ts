// Terms & conditions files (docs/quotations-block.md "Terms & conditions
// files"): the business's T&C PDFs with versions, which one a quote goes
// with (its own choice or its template's), and putting its pages on the end
// of a quote's PDF.

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { badRequest, notFound, requireCompany, type RequestContext } from "@grid/core";
import { attachFile, audit, cacheRoot, db, getRenderingSettings, pageDpi, pdfLongestSideInches, readStoredFile, renderPdfPages } from "@grid/db";
import type { FieldDef, FieldValues } from "@grid/block-templates/types";
import type { QuoteSnapshot } from "./snapshot";

const MOD = "quotes";

export type TermsPlacement = "END" | "SEPARATE";
export const PLACEMENTS: { value: TermsPlacement; label: string }[] = [
  { value: "END", label: "On the end of the quote's PDF" },
  { value: "SEPARATE", label: "As a separate file" },
];

/** The T&C file frozen into a sent quote's snapshot. */
export type SnapshotTerms = NonNullable<QuoteSnapshot["termsFile"]>;

// ---------------------------------------------------------------------
// Settings › Terms & conditions
// ---------------------------------------------------------------------

export async function listTerms(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const docs = await db.quoteTermsDoc.findMany({ where: { companyId }, orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }], include: { versions: { orderBy: { number: "desc" } } } });
  const names = new Map(
    (await db.user.findMany({ where: { id: { in: docs.flatMap((doc) => doc.versions.map((version) => version.uploadedById ?? "")) } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]),
  );
  return docs.map((doc) => ({
    id: doc.id,
    name: doc.name,
    archived: !!doc.archivedAt,
    versions: doc.versions.map((version) => ({ id: version.id, number: version.number, pages: version.pages, createdAt: version.createdAt, by: names.get(version.uploadedById ?? "") ?? null, current: version.id === doc.currentVersionId })),
  }));
}

/** A just-uploaded PDF made into a T&C version: checked, attached to Quotes, its pages counted. */
async function addVersion(ctx: RequestContext, docId: string, fileId: string) {
  const companyId = requireCompany(ctx);
  const file = await db.storedFile.findFirst({ where: { id: fileId, companyId, purgedAt: null } });
  if (!file || file.mime !== "application/pdf") throw badRequest("Upload the Terms & conditions as a PDF");
  let pages: number;
  try {
    pages = (await PDFDocument.load(await readStoredFile(file), { ignoreEncryption: true })).getPageCount();
  } catch {
    throw badRequest("That PDF can't be read. Save it again as a PDF and upload it.");
  }
  return db.$transaction(async (tx) => {
    try {
      await attachFile(tx, fileId, { companyId, userId: ctx.userId, blockId: MOD });
    } catch {
      throw badRequest("That upload can't be used. Try uploading it again.");
    }
    const last = await tx.quoteTermsVersion.findFirst({ where: { docId }, orderBy: { number: "desc" }, select: { number: true } });
    const version = await tx.quoteTermsVersion.create({ data: { docId, number: (last?.number ?? 0) + 1, fileId, sha256: file.sha256, pages, uploadedById: ctx.userId } });
    await tx.quoteTermsDoc.update({ where: { id: docId }, data: { currentVersionId: version.id } });
    return version;
  });
}

export async function createTerms(ctx: RequestContext, input: { name: string; fileId: string }) {
  const companyId = requireCompany(ctx);
  const doc = await db.quoteTermsDoc.create({ data: { companyId, name: input.name, createdById: ctx.userId } });
  try {
    await addVersion(ctx, doc.id, input.fileId);
  } catch (error) {
    await db.quoteTermsDoc.delete({ where: { id: doc.id } });
    throw error;
  }
  await db.$transaction((tx) => audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "QuoteTermsDoc", entityId: doc.id, action: "created", diff: { name: input.name } }));
  return { id: doc.id };
}

async function ownTerms(companyId: string, id: string) {
  const doc = await db.quoteTermsDoc.findFirst({ where: { id, companyId } });
  if (!doc) throw notFound("Those Terms & conditions aren't there any more");
  return doc;
}

/** Upload a new version: quotes sent before keep the version they went with. */
export async function newTermsVersion(ctx: RequestContext, id: string, input: { fileId: string }) {
  const companyId = requireCompany(ctx);
  const doc = await ownTerms(companyId, id);
  const version = await addVersion(ctx, id, input.fileId);
  await db.$transaction((tx) => audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "QuoteTermsDoc", entityId: id, action: "new_version", diff: { name: doc.name, version: version.number } }));
  return { id, version: version.number };
}

export async function updateTerms(ctx: RequestContext, id: string, input: { name?: string; archived?: boolean }) {
  const companyId = requireCompany(ctx);
  const doc = await ownTerms(companyId, id);
  await db.$transaction(async (tx) => {
    await tx.quoteTermsDoc.update({
      where: { id },
      data: { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}) },
    });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      entityType: "QuoteTermsDoc",
      entityId: id,
      action: input.archived === true ? "archived" : input.archived === false ? "unarchived" : "renamed",
      diff: { name: input.name ?? doc.name },
    });
  });
  return { id };
}

// ---------------------------------------------------------------------
// Which T&C a quote goes with
// ---------------------------------------------------------------------

/** The T&C a template can name (its settings, shown in the template editor). */
export async function termsTemplateSettings(ctx: RequestContext): Promise<FieldDef[]> {
  const companyId = requireCompany(ctx);
  const docs = await db.quoteTermsDoc.findMany({ where: { companyId, archivedAt: null, currentVersionId: { not: null } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return [
    {
      key: "termsDocId",
      label: "Terms & conditions file",
      hint: "Upload them in Settings › Terms & conditions. Each quote can change it.",
      kind: "select",
      choices: [{ value: "", label: "None" }, ...docs.map((doc) => ({ value: doc.id, label: doc.name }))],
      default: "",
    },
    { key: "termsPlacement", label: "How it goes with the quote", kind: "select", choices: PLACEMENTS, default: "END", showIf: { key: "termsDocId", values: docs.map((doc) => doc.id) } },
  ];
}

/**
 * The T&C file a quote goes with right now: its own choice, else its
 * template's. Null when there's none (or it's been archived since).
 */
export async function termsFor(
  companyId: string,
  quote: { termsChoice: string; termsDocId: string | null; termsPlacement: string | null },
  templateSettings: FieldValues,
): Promise<SnapshotTerms | null> {
  if (quote.termsChoice === "NONE") return null;
  const docId = quote.termsChoice === "CHOSEN" ? quote.termsDocId : (templateSettings.termsDocId as string | undefined) || null;
  if (!docId) return null;
  const doc = await db.quoteTermsDoc.findFirst({ where: { id: docId, companyId, archivedAt: null } });
  if (!doc?.currentVersionId) return null;
  const version = await db.quoteTermsVersion.findUniqueOrThrow({ where: { id: doc.currentVersionId } });
  const placement = (quote.termsPlacement ?? templateSettings.termsPlacement ?? "END") === "SEPARATE" ? "SEPARATE" : "END";
  return { docId: doc.id, versionId: version.id, name: doc.name, version: version.number, fileId: version.fileId, sha256: version.sha256, pages: version.pages, placement };
}

/** The T&C names a quote's T&C box offers. */
export async function termsChoicesFor(companyId: string) {
  return db.quoteTermsDoc.findMany({ where: { companyId, archivedAt: null, currentVersionId: { not: null } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

export async function termsBytes(terms: SnapshotTerms): Promise<Buffer> {
  const file = await db.storedFile.findUniqueOrThrow({ where: { id: terms.fileId } });
  return readStoredFile(file);
}

/**
 * PDFs one after the other (the quote, its T&C, the signing certificate).
 * `numberParts`: which parts get "Page x of y" stamped, counting every page
 * (the T&C keep their own footers).
 */
export async function joinPdfs(parts: Buffer[], numbering?: { numberParts: number[]; marginsMm: [number, number, number, number] }): Promise<Buffer> {
  const joined = await PDFDocument.create();
  const numbered: number[] = [];
  for (const [partIndex, part] of parts.entries()) {
    const source = await PDFDocument.load(part, { ignoreEncryption: true });
    for (const page of await joined.copyPages(source, source.getPageIndices())) {
      if (numbering?.numberParts.includes(partIndex)) numbered.push(joined.getPageCount());
      joined.addPage(page);
    }
  }
  if (numbering && numbered.length) {
    const font = await joined.embedFont(StandardFonts.Helvetica);
    const total = joined.getPageCount();
    const millimetre = 72 / 25.4;
    for (const index of numbered) {
      const page = joined.getPage(index);
      const text = `Page ${index + 1} of ${total}`;
      const size = 6;
      page.drawText(text, {
        x: page.getWidth() - numbering.marginsMm[1] * millimetre - font.widthOfTextAtSize(text, size),
        y: Math.min(numbering.marginsMm[2], 18) * millimetre * 0.2,
        size,
        font,
        color: rgb(0.42, 0.45, 0.5),
      });
    }
  }
  return Buffer.from(await joined.save());
}

// ---------------------------------------------------------------------
// Looking at a T&C PDF inside Grid (page pictures, never a new tab)
// ---------------------------------------------------------------------

async function ownVersion(ctx: RequestContext, versionId: string) {
  const companyId = requireCompany(ctx);
  const version = await db.quoteTermsVersion.findUnique({ where: { id: versionId }, include: { doc: true } });
  if (!version || version.doc.companyId !== companyId) throw notFound();
  return version;
}

const termsFolder = (versionId: string, key?: string) => (key ? cacheRoot("quotes", "terms", versionId, key) : cacheRoot("quotes", "terms", versionId));

export async function termsPages(ctx: RequestContext, versionId: string) {
  const version = await ownVersion(ctx, versionId);
  const { quotes: level } = await getRenderingSettings();
  const key = createHash("sha256").update(version.sha256).update(level).digest("hex").slice(0, 24);
  const folder = termsFolder(versionId, key);
  let sizes = await readFile(path.join(folder, "sizes.json"), "utf8").then((text) => JSON.parse(text) as [number, number][]).catch(() => null);
  if (!sizes) {
    const work = await mkdtemp(path.join(tmpdir(), "grid-terms-"));
    try {
      const file = path.join(work, "terms.pdf");
      await writeFile(file, await readStoredFile(await db.storedFile.findUniqueOrThrow({ where: { id: version.fileId } })));
      sizes = await renderPdfPages(file, folder, { dpi: pageDpi(level, await pdfLongestSideInches(file)), timeoutMs: 2 * 60_000 });
      await writeFile(path.join(folder, "sizes.json"), JSON.stringify(sizes));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }
  return { key, pages: sizes, name: version.doc.name, number: version.number };
}

export async function termsPageResponse(ctx: RequestContext, versionId: string, key: string, name: string) {
  if (!/^[0-9a-f]{24}$/.test(key) || !/^p\d{1,4}\.jpg$/.test(name)) throw notFound();
  await ownVersion(ctx, versionId);
  const full = path.join(termsFolder(versionId, key), name);
  try {
    const stats = await stat(/*turbopackIgnore: true*/ full);
    return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ full)) as ReadableStream, {
      headers: { "content-type": "image/jpeg", "content-length": String(stats.size), "cache-control": "private, max-age=31536000, immutable" },
    });
  } catch {
    throw notFound();
  }
}

export async function termsDownload(ctx: RequestContext, versionId: string) {
  const version = await ownVersion(ctx, versionId);
  const data = await readStoredFile(await db.storedFile.findUniqueOrThrow({ where: { id: version.fileId } }));
  return new Response(new Uint8Array(data), {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${`${version.doc.name} v${version.number}.pdf`.replace(/[^\w.\- ]/g, "")}"`, "cache-control": "private, no-store" },
  });
}

/** T&C files: anyone in the business who can see quotes. */
export async function canReadTermsFile(ctx: RequestContext, fileId: string) {
  if (!ctx.companyId || !ctx.permissions.has("quotes.view")) return false;
  return !!(await db.quoteTermsVersion.findFirst({ where: { fileId, doc: { companyId: ctx.companyId } } }));
}
