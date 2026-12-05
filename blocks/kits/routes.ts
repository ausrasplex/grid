// HTTP routes, mounted at /api/kits.
import type { Routes } from "@grid/core";
import * as kits from "./service";
import { addToQuoteSchema, kitSchema, settingsSchema } from "./validation";

export const routes: Routes = {
  // Settings › Kits
  "GET /settings": { permission: "kits.view", handler: (ctx) => kits.getSettings(ctx) },
  "PUT /settings": { permission: "kits.manage", handler: (ctx, request) => kits.updateSettings(ctx, settingsSchema.parse(request.body)) },

  // Materials' prices for Kit lines (Materials part 5): cost, and the price before the quote's own markups.
  "GET /materials": { permission: "kits.view", handler: (ctx, request) => kits.materialPrices(ctx, (request.query.get("ids") ?? "").split(",").filter(Boolean).slice(0, 500)) },

  // The list and one Kit
  "GET /": { permission: "kits.view", handler: (ctx) => kits.listKits(ctx) },
  "POST /": { permission: "kits.manage", handler: (ctx, request) => kits.saveKit(ctx, null, kitSchema.parse(request.body)) },
  "GET /:id": { permission: "kits.view", handler: (ctx, request) => kits.getKit(ctx, request.params.id!) },
  "PUT /:id": { permission: "kits.manage", handler: (ctx, request) => kits.saveKit(ctx, request.params.id!, kitSchema.parse(request.body)) },
  "DELETE /:id": { permission: "kits.manage", handler: (ctx, request) => kits.deleteKit(ctx, request.params.id!) },
  "POST /:id/duplicate": { permission: "kits.manage", handler: (ctx, request) => kits.duplicateKit(ctx, request.params.id!) },

  // Add a Kit to a draft quote (also needs quotes.create, checked inside).
  "POST /:id/add": { permission: "kits.view", handler: (ctx, request) => kits.addToQuote(ctx, request.params.id!, addToQuoteSchema.parse(request.body)) },
};
