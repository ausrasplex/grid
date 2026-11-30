// Printing tags for a worker's own tools (docs/worker-assets-block.md "QR
// tags"): the same label sheets and sticker drawing as Company Assets
// (templates' sticker-layouts.ts and sticker-document.tsx), with the
// worker's name instead of the business's and "Tool No. 12". The layout
// used last is offered first next time.

import "server-only";
import { badRequest, type RequestContext } from "@grid/core";
import { db, routeCodeUrl } from "@grid/db";
import { layoutById, placeStickers, STICKER_LAYOUTS, type StickerLayout } from "@grid/block-templates/sticker-layouts";
import type { Sticker } from "@grid/block-templates/sticker-document";
import { ownAsset } from "./service";

const MM_PER_INCH = 25.4;

/** The ready-made layouts (Custom ones are for businesses, in Company Assets). */
export const WORKER_STICKER_LAYOUTS: StickerLayout[] = STICKER_LAYOUTS;

/** One tool's QR code as SVG, for its page. */
export async function tagSvg(ctx: RequestContext, id: string) {
  const asset = await ownAsset(db, ctx, id);
  const { toString } = await import("qrcode");
  return toString(routeCodeUrl(asset.tagCode), { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}

export async function stickerPdf(ctx: RequestContext, query: { ids: string; layout: string; start: number }) {
  const ids = [...new Set(query.ids.split(",").map((id) => id.trim()).filter(Boolean))].slice(0, 500);
  const rows = await db.workerAsset.findMany({ where: { ownerUserId: ctx.userId, deletedAt: null, id: { in: ids } }, orderBy: { number: "asc" }, select: { number: true, name: true, tagCode: true } });
  if (!rows.length) throw badRequest("Pick the tools to print tags for");
  const layout = layoutById(query.layout);
  const { toString } = await import("qrcode");
  const stickers: Sticker[] = [];
  for (const row of rows) {
    // M: still reads with a scuffed corner, without making the code too dense for a small sticker.
    const qrSvg = await toString(routeCodeUrl(row.tagCode), { type: "svg", margin: 0, errorCorrectionLevel: "M" });
    stickers.push({ number: row.number, name: row.name, code: row.tagCode, qrSvg });
  }
  const owner = (await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }))?.name ?? "";
  const [{ renderPdf, toHtml }, { StickerDocument }, { createElement }] = await Promise.all([import("@grid/block-templates"), import("@grid/block-templates/sticker-document"), import("react")]);
  const html = await toHtml(createElement(StickerDocument, { layout, placed: placeStickers(layout, stickers, query.start), owner, logoDataUrl: null, numberWords: "Tool No.", title: "Tool tags" }));
  const pdf = await renderPdf(html, { sheet: { widthIn: layout.page.width / MM_PER_INCH, heightIn: layout.page.height / MM_PER_INCH } });
  await db.workerAssetSettings.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, stickerLayout: layout.id }, update: { stickerLayout: layout.id } });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${rows.length === 1 ? `Tool tag ${rows[0]!.number}` : `Tool tags (${rows.length})`}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}

