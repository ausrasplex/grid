// Showing a tool's manual or receipt inside Grid (CLAUDE.md "PDFs": never a
// new tab, which leaves the installed app), as Company Assets does. A PDF is
// turned into page pictures once, kept in the cache (Grid can rebuild them),
// and shown with PageViewer; a picture shows as it is.

import "server-only";
import { createReadStream } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { notFound, type RequestContext } from "@grid/core";
import { cacheRoot, db, getRenderingSettings, pageDpi, pdfLongestSideInches, renderPdfPages, storedFilePath } from "@grid/db";
import { ownAsset } from "./service";

/** A file the tool can show: one of its documents, or a copy's shared one. */
async function viewableFile(ctx: RequestContext, assetId: string, fileId: string) {
  const asset = await ownAsset(db, ctx, assetId);
  const document = await db.workerAssetDocument.findFirst({
    where: { fileId, deletedAt: null, asset: { ownerUserId: ctx.userId, OR: [{ id: assetId }, ...(asset.docSetId ? [{ docSetId: asset.docSetId }] : [])] } },
    select: { title: true },
  });
  if (!document) throw notFound("That file isn't on this tool");
  const file = await db.storedFile.findFirst({ where: { id: fileId, purgedAt: null } });
  if (!file) throw notFound("That file has gone");
  return { file, title: document.title };
}

const folderFor = (fileId: string, level: string) => cacheRoot("workerassets", fileId, `pages-${level}`);

/** What the viewer shows: page pictures for a PDF, or the picture itself. */
export async function viewFile(ctx: RequestContext, assetId: string, fileId: string) {
  const { file, title } = await viewableFile(ctx, assetId, fileId);
  if (file.mime.startsWith("image/")) return { title, kind: "image" as const, level: null, pages: [] as [number, number][] };
  if (file.mime !== "application/pdf") return { title, kind: "download" as const, level: null, pages: [] as [number, number][] };
  const { quotes: level } = await getRenderingSettings();
  const folder = folderFor(fileId, level);
  let sizes = await readFile(/*turbopackIgnore: true*/ path.join(folder, "sizes.json"), "utf8")
    .then((text) => JSON.parse(text) as [number, number][])
    .catch(() => null);
  if (!sizes) {
    const source = storedFilePath(file);
    sizes = await renderPdfPages(source, folder, { dpi: pageDpi(level, await pdfLongestSideInches(source)), timeoutMs: 2 * 60_000 });
    await writeFile(/*turbopackIgnore: true*/ path.join(folder, "sizes.json"), JSON.stringify(sizes));
  }
  return { title, kind: "pdf" as const, level, pages: sizes };
}

/** One page picture ("p2.jpg"). A file's pictures never change, so phones keep them. */
export async function pagePicture(ctx: RequestContext, assetId: string, fileId: string, level: string, name: string) {
  await viewableFile(ctx, assetId, fileId);
  if (!/^[A-Z]+$/.test(level) || !/^p\d{1,4}\.jpg$/.test(name)) throw notFound();
  const full = path.join(folderFor(fileId, level), name);
  try {
    const stats = await stat(/*turbopackIgnore: true*/ full);
    return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ full)) as ReadableStream, {
      headers: { "content-type": "image/jpeg", "content-length": String(stats.size), "cache-control": "private, max-age=31536000, immutable" },
    });
  } catch {
    throw notFound();
  }
}
