// The invoice PDF inside Grid: its pages as pictures, so it opens on its
// own page in the app instead of the phone's PDF app or a browser tab.
// Kept in <files>/.cache/invoices/pdf/<invoiceId>/<key> (key = the PDF's
// fingerprint and the Quote PDFs sharpness level, Settings › Plans & PDFs).

import "server-only";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { notFound, requireCompany, type RequestContext } from "@grid/core";
import { cacheRoot, db, getRenderingSettings, pageDpi, pdfLongestSideInches, renderPdfPages } from "@grid/db";
import { invoicePdfFile } from "./service";

/** How many renders of one invoice to keep (a draft changes as it's edited). */
const RENDERS_KEPT = 3;
const folderFor = (invoiceId: string, key?: string) => (key ? cacheRoot("invoices", "pdf", invoiceId, key) : cacheRoot("invoices", "pdf", invoiceId));

const pdfResponse = (pdf: Buffer, filename: string, download: boolean) =>
  new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/[^\w.\- ]/g, "")}"`,
      "cache-control": "private, no-store",
    },
  });

/** The PDF file itself (Download). */
export async function invoicePdf(ctx: RequestContext, id: string, download: boolean) {
  const { pdf, filename } = await invoicePdfFile(ctx, id);
  return pdfResponse(pdf, filename, download);
}

export async function invoicePdfPages(ctx: RequestContext, id: string) {
  const { pdf, filename, invoice } = await invoicePdfFile(ctx, id);
  const { quotes: level } = await getRenderingSettings();
  const key = createHash("sha256").update(pdf).update(level).digest("hex").slice(0, 24);
  const folder = folderFor(id, key);
  let sizes = await readFile(/*turbopackIgnore: true*/ path.join(folder, "sizes.json"), "utf8")
    .then((text) => JSON.parse(text) as [number, number][])
    .catch(() => null);
  if (!sizes) {
    const work = await mkdtemp(path.join(tmpdir(), "grid-invoice-pdf-"));
    try {
      const file = path.join(work, "invoice.pdf");
      await writeFile(file, pdf);
      sizes = await renderPdfPages(file, folder, { dpi: pageDpi(level, await pdfLongestSideInches(file)), timeoutMs: 2 * 60_000 });
      await writeFile(/*turbopackIgnore: true*/ path.join(folder, "sizes.json"), JSON.stringify(sizes));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
    const others = await readdir(folderFor(id), { withFileTypes: true }).catch(() => []);
    const dated = await Promise.all(
      others.filter((entry) => entry.isDirectory() && entry.name !== key).map(async (entry) => ({ name: entry.name, at: (await stat(folderFor(id, entry.name)).catch(() => null))?.mtimeMs ?? 0 })),
    );
    for (const old of dated.sort((first, second) => second.at - first.at).slice(RENDERS_KEPT - 1)) await rm(folderFor(id, old.name), { recursive: true, force: true });
  }
  return { key, pages: sizes, filename, number: invoice.number, title: invoice.title, draft: invoice.status === "DRAFT" };
}

/** One page picture ("p2.jpg"). A key's pictures never change, so phones keep them. */
export async function invoicePageResponse(ctx: RequestContext, id: string, key: string, name: string) {
  if (!/^[0-9a-f]{24}$/.test(key) || !/^p\d{1,4}\.jpg$/.test(name)) throw notFound();
  const companyId = requireCompany(ctx);
  if (!(await db.invoice.findFirst({ where: { id, companyId, deletedAt: null }, select: { id: true } }))) throw notFound();
  const full = path.join(folderFor(id, key), name);
  try {
    const stats = await stat(/*turbopackIgnore: true*/ full);
    return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ full)) as ReadableStream, {
      headers: { "content-type": "image/jpeg", "content-length": String(stats.size), "cache-control": "private, max-age=31536000, immutable" },
    });
  } catch {
    throw notFound();
  }
}

/** A deleted job or business: its invoices' page pictures go too. */
export async function dropCache(invoiceIds: string[]) {
  for (const id of invoiceIds) await rm(folderFor(id), { recursive: true, force: true });
}
