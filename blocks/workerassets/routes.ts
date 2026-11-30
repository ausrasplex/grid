// HTTP routes, mounted at /api/workerassets. Your own tools only: no
// business needed, and no permission beyond being signed in (like the Wallet).
import { z } from "zod";
import type { RouteDef, RouteHandler, Routes } from "@grid/core";
import * as svc from "./service";
import * as servicing from "./servicing";
import * as prices from "./prices";
import * as stickers from "./stickers";
import * as viewer from "./viewer";
import {
  assetSchema,
  checkSchema,
  documentSchema,
  duplicateSchema,
  lendSchema,
  partSchema,
  priceSourceSchema,
  renameDocumentSchema,
  returnSchema,
  routineSchema,
  settingsSchema,
  stickerQuery,
  worksWithSchema,
} from "./validation";

const sectionsSchema = z.object({ partsEnabled: z.boolean().optional(), serviceEnabled: z.boolean().optional(), replacementFromPrices: z.boolean().optional() }).strict();
const archivedSchema = z.object({ archived: z.boolean() }).strict();

/** Every route here is the signed-in person's own: no business needs picking. */
const mine = (handler: RouteHandler): RouteDef => ({ requireCompany: false, handler });

export const routes: Routes = {
  // Tools
  "GET /": mine((ctx, request) => svc.myAssets(ctx, { archived: request.query.get("archived") === "1" })),
  "POST /": mine((ctx, request) => svc.saveAsset(ctx, null, assetSchema.parse(request.body))),
  "GET /stickers.pdf": mine((ctx, request) => stickers.stickerPdf(ctx, stickerQuery.parse(Object.fromEntries(request.query)))),
  "GET /makes": mine((ctx) => svc.myMakes(ctx)),
  "GET /settings": mine((ctx) => svc.tagSettings(ctx)),
  "PUT /settings": mine((ctx, request) => svc.saveTagSettings(ctx, settingsSchema.parse(request.body))),
  "GET /:id": mine((ctx, request) => svc.getAsset(ctx, request.params.id!)),
  "PUT /:id": mine((ctx, request) => svc.saveAsset(ctx, request.params.id!, assetSchema.parse(request.body))),
  "PUT /:id/sections": mine(async (ctx, request) => {
    const sections = sectionsSchema.parse(request.body);
    await svc.setSections(ctx, request.params.id!, sections);
    // Following the shops: the replacement cost takes the cheapest price now, not at the next check.
    if (sections.replacementFromPrices) await prices.syncReplacement(request.params.id!);
    return svc.getAsset(ctx, request.params.id!);
  }),
  "PUT /:id/archived": mine((ctx, request) => svc.setArchived(ctx, request.params.id!, archivedSchema.parse(request.body).archived)),
  "POST /:id/new-tag": mine((ctx, request) => svc.newTag(ctx, request.params.id!)),
  "POST /:id/duplicate": mine((ctx, request) => svc.duplicate(ctx, request.params.id!, duplicateSchema.parse(request.body).copies)),
  "DELETE /:id": mine((ctx, request) => svc.deleteAsset(ctx, request.params.id!)),

  // Parts
  "POST /:id/parts": mine((ctx, request) => svc.savePart(ctx, request.params.id!, null, partSchema.parse(request.body))),
  "PUT /:id/parts/:partId": mine((ctx, request) => svc.savePart(ctx, request.params.id!, request.params.partId!, partSchema.parse(request.body))),
  "DELETE /:id/parts/:partId": mine((ctx, request) => svc.removePart(ctx, request.params.id!, request.params.partId!)),

  // Works with
  "POST /:id/works-with": mine((ctx, request) => svc.linkWorksWith(ctx, request.params.id!, worksWithSchema.parse(request.body).otherId)),
  "DELETE /:id/works-with/:otherId": mine((ctx, request) => svc.unlinkWorksWith(ctx, request.params.id!, request.params.otherId!)),

  // Lent to
  "POST /:id/lend": mine((ctx, request) => svc.lend(ctx, request.params.id!, lendSchema.parse(request.body))),
  "POST /:id/given-back": mine((ctx, request) => svc.giveBack(ctx, request.params.id!, returnSchema.parse(request.body).returnedOn)),

  // Manuals, links and documents
  "POST /:id/documents": mine((ctx, request) => svc.addDocument(ctx, request.params.id!, documentSchema.parse(request.body))),
  "PUT /:id/documents/:documentId": mine((ctx, request) => svc.renameDocument(ctx, request.params.id!, request.params.documentId!, renameDocumentSchema.parse(request.body))),
  "DELETE /:id/documents/:documentId": mine((ctx, request) => svc.removeDocument(ctx, request.params.id!, request.params.documentId!)),
  "GET /:id/files/:fileId/pages/:level/:name": mine((ctx, request) => viewer.pagePicture(ctx, request.params.id!, request.params.fileId!, request.params.level!, request.params.name!)),

  // Service (when switched on)
  "POST /:id/routines": mine((ctx, request) => servicing.saveRoutine(ctx, request.params.id!, null, routineSchema.parse(request.body))),
  "PUT /:id/routines/:routineId": mine((ctx, request) => servicing.saveRoutine(ctx, request.params.id!, request.params.routineId!, routineSchema.parse(request.body))),
  "DELETE /:id/routines/:routineId": mine((ctx, request) => servicing.removeRoutine(ctx, request.params.id!, request.params.routineId!)),
  "POST /:id/checks": mine((ctx, request) => servicing.saveCheck(ctx, request.params.id!, null, checkSchema.parse(request.body))),
  "PUT /:id/checks/:checkId": mine((ctx, request) => servicing.saveCheck(ctx, request.params.id!, request.params.checkId!, checkSchema.parse(request.body))),
  "DELETE /:id/checks/:checkId": mine((ctx, request) => servicing.deleteCheck(ctx, request.params.id!, request.params.checkId!)),

  // Price tracking
  "POST /:id/prices": mine((ctx, request) => prices.addSource(ctx, request.params.id!, priceSourceSchema.parse(request.body))),
  "PUT /:id/prices/:sourceId": mine((ctx, request) => prices.updateSource(ctx, request.params.id!, request.params.sourceId!, priceSourceSchema.parse(request.body))),
  "POST /:id/prices/:sourceId/check": mine((ctx, request) => prices.checkNow(ctx, request.params.id!, request.params.sourceId!)),
  "DELETE /:id/prices/:sourceId": mine((ctx, request) => prices.removeSource(ctx, request.params.id!, request.params.sourceId!)),
};
