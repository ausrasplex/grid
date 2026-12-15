// HTTP routes, mounted at /api/quotes.
import { z } from "zod";
import { forbidden, type Routes } from "@grid/core";
import * as svc from "./service";
import {
  acceptSchema,
  createQuoteSchema,
  declineSchema,
  voidSchema,
  priceItemSchema,
  sendSchema,
  taxCodeSchema,
  taxSettingsSchema,
  updateQuoteSchema,
  uploadQuoteSchema,
  userSettingsSchema,
  termsCreateSchema,
  termsVersionSchema,
  termsUpdateSchema,
  variationSchema,
} from "./validation";
import * as terms from "./terms";
import * as markups from "./markups";

/** Update a draft's costs and markups (Materials part 5 step 5): the lines by their place on the quote. */
const applyChangesSchema = z.object({ lines: z.array(z.number().int().min(0)).max(500), markups: z.boolean() }).strict();
const keepChangesSchema = z.object({ fingerprint: z.string().min(8).max(64) }).strict();

/** A markup %: 0 or more, or empty for "not set here" (docs/materials-block.md §8). */
const markupBody = z.object({ percent: z.number().min(0).max(10000).nullable() });

const listQuery = z.object({ tab: z.enum(["open", "draft", "sent", "won", "all"]).optional(), q: z.string().max(200).optional() });
const itemsQuery = z.object({
  q: z.string().max(200).optional(),
  /** Labour rates or set prices (materials come from Materials). */
  kind: z.enum(["LABOUR", "SET"]).optional(),
  /** Comma-separated item ids (the take-off's linked items). */
  ids: z
    .string()
    .max(4000)
    .optional()
    .transform((value) => (value ? value.split(",").filter(Boolean).slice(0, 200) : undefined)),
});
const queryParams = (request: { query: URLSearchParams }) => Object.fromEntries(request.query);

export const routes: Routes = {
  // Settings › Terms & conditions (docs/quotations-block.md "Terms & conditions files").
  "GET /terms": { permission: "quotes.view", handler: (ctx) => terms.listTerms(ctx) },
  "POST /terms": { permission: "quotes.settings.manage", handler: (ctx, request) => terms.createTerms(ctx, termsCreateSchema.parse(request.body)) },
  "PATCH /terms/:id": { permission: "quotes.settings.manage", handler: (ctx, request) => terms.updateTerms(ctx, request.params.id!, termsUpdateSchema.parse(request.body)) },
  "POST /terms/:id/versions": { permission: "quotes.settings.manage", handler: (ctx, request) => terms.newTermsVersion(ctx, request.params.id!, termsVersionSchema.parse(request.body)) },
  "GET /terms/versions/:versionId/pages": { permission: "quotes.view", handler: (ctx, request) => terms.termsPages(ctx, request.params.versionId!) },
  "GET /terms/versions/:versionId/pages/:key/:name": { permission: "quotes.view", handler: (ctx, request) => terms.termsPageResponse(ctx, request.params.versionId!, request.params.key!, request.params.name!) },
  "GET /terms/versions/:versionId/pdf": { permission: "quotes.view", handler: (ctx, request) => terms.termsDownload(ctx, request.params.versionId!) },
  // Tax & currency
  "GET /settings": { permission: "quotes.view", handler: (ctx) => svc.getTaxSettings(ctx) },
  // Settings › You › Quote screen (each person's own)
  "GET /me/settings": { permission: "quotes.view", handler: (ctx) => svc.userSettings(ctx) },
  "PUT /me/settings": { permission: "quotes.view", handler: (ctx, request) => svc.updateUserSettings(ctx, userSettingsSchema.parse(request.body)) },
  "PUT /settings": { permission: "quotes.settings.manage", handler: (ctx, request) => svc.updateTaxSettings(ctx, taxSettingsSchema.parse(request.body)) },
  "POST /settings/codes": { permission: "quotes.settings.manage", handler: (ctx, request) => svc.saveTaxCode(ctx, null, taxCodeSchema.parse(request.body)) },
  "PUT /settings/codes/:id": { permission: "quotes.settings.manage", handler: (ctx, request) => svc.saveTaxCode(ctx, request.params.id!, taxCodeSchema.parse(request.body)) },
  "GET /settings/codes/:id/usage": { permission: "quotes.settings.manage", handler: (ctx, request) => svc.taxCodeUsage(ctx, request.params.id!) },
  // ?moveTo=<rate id> moves price list items, draft quotes and the default onto it; left out means no tax.
  "DELETE /settings/codes/:id": {
    permission: "quotes.settings.manage",
    handler: (ctx, request) => svc.deleteTaxCode(ctx, request.params.id!, z.string().uuid().nullable().parse(request.query.get("moveTo") || null)),
  },


  // Price list
  // A client's and a job's own materials markup (docs/materials-block.md §8): only for people who see costs.
  "PUT /markups/client/:id": { permission: "quotes.costs.view", handler: (ctx, request) => markups.setClientMarkup(ctx, "client", request.params.id!, markupBody.parse(request.body).percent) },
  "PUT /markups/client-business/:id": { permission: "quotes.costs.view", handler: (ctx, request) => markups.setClientMarkup(ctx, "business", request.params.id!, markupBody.parse(request.body).percent) },
  "GET /markups/job/:id": { permission: "quotes.costs.view", handler: (ctx, request) => markups.jobMarkupView(ctx, request.params.id!) },
  "PUT /markups/job/:id": { permission: "quotes.costs.view", handler: (ctx, request) => markups.setJobMarkup(ctx, request.params.id!, markupBody.parse(request.body).percent) },
  "GET /items": { permission: "quotes.view", handler: (ctx, request) => svc.listPriceItems(ctx, itemsQuery.parse(queryParams(request))) },
  "POST /items": { permission: "quotes.pricebook.manage", handler: (ctx, request) => svc.savePriceItem(ctx, null, priceItemSchema.parse(request.body)) },
  "PUT /items/:id": { permission: "quotes.pricebook.manage", handler: (ctx, request) => svc.savePriceItem(ctx, request.params.id!, priceItemSchema.parse(request.body)) },
  "DELETE /items/:id": { permission: "quotes.pricebook.manage", handler: (ctx, request) => svc.deletePriceItem(ctx, request.params.id!) },
  // Brands moved to Materials (/api/materials/brands).

  // Quotes
  "GET /": { permission: "quotes.view", handler: (ctx, request) => svc.listQuotes(ctx, listQuery.parse(queryParams(request))) },
  // The Quotes list page: every quote matching ?q= (all statuses) with its Filters dialog's groups.
  "GET /list": {
    permission: "quotes.view",
    handler: async (ctx, request) => (await import("./list-page")).quotesPage(ctx, { q: request.query.get("q")?.slice(0, 200) || undefined }),
  },
  "POST /": { permission: "quotes.create", handler: (ctx, request) => svc.createQuote(ctx, createQuoteSchema.parse(request.body)) },
  // A quote made outside Grid: upload its PDF first (/api/files), then this.
  "POST /upload": { permission: "quotes.create", handler: (ctx, request) => svc.uploadQuote(ctx, uploadQuoteSchema.parse(request.body)) },
  "GET /:id": { permission: "quotes.view", handler: (ctx, request) => svc.getQuote(ctx, request.params.id!) },
  // "Costs have changed" / "Markups have changed" on a draft (Materials part 5 step 5): see, update, or keep as is.
  "GET /:id/changes": { permission: "quotes.costs.view", handler: async (ctx, request) => (await import("./changes")).quoteChanges(ctx, request.params.id!) },
  "POST /:id/changes": {
    permission: "quotes.create",
    handler: async (ctx, request) => {
      if (!ctx.permissions.has("quotes.costs.view")) throw forbidden("Updating costs needs See costs and margins");
      return (await import("./changes")).applyQuoteChanges(ctx, request.params.id!, applyChangesSchema.parse(request.body));
    },
  },
  "POST /:id/changes/keep": { permission: "quotes.costs.view", handler: async (ctx, request) => (await import("./changes")).keepQuoteChanges(ctx, request.params.id!, keepChangesSchema.parse(request.body).fingerprint) },
  "PATCH /:id": { permission: "quotes.create", handler: (ctx, request) => svc.updateQuote(ctx, request.params.id!, updateQuoteSchema.parse(request.body)) },
  // A never-sent draft (quotes.create), or a finished quote (quotes.delete, Owners and Admins): deleting.ts checks which.
  "DELETE /:id": { permission: "quotes.view", handler: async (ctx, request) => (await import("./deleting")).deleteQuote(ctx, request.params.id!) },
  "POST /:id/restore": { permission: "quotes.delete", handler: async (ctx, request) => (await import("./deleting")).restoreQuote(ctx, request.params.id!) },
  "GET /:id/pdf": {
    permission: "quotes.view",
    handler: (ctx, request) => svc.quotePdf(ctx, request.params.id!, { revisionId: request.query.get("rev"), download: request.query.get("download") === "1", signed: request.query.get("signed") === "1" }),
  },
  // The PDF inside Grid: its pages as pictures (?rev=<revision> or ?signed=1, like /pdf).
  "GET /:id/pdf/pages": {
    permission: "quotes.view",
    handler: (ctx, request) => svc.quotePdfPages(ctx, request.params.id!, { revisionId: request.query.get("rev"), signed: request.query.get("signed") === "1" }),
  },
  "GET /:id/pdf/pages/:key/:name": { permission: "quotes.view", handler: (ctx, request) => svc.quotePdfPageResponse(ctx, request.params.id!, request.params.key!, request.params.name!) },
  "POST /:id/send": { permission: "quotes.send", handler: (ctx, request) => svc.sendQuote(ctx, request.params.id!, sendSchema.parse(request.body)) },
  // Take-off from plans (phase 4c): the job to count from (a Quoting job is made when there's none).
  "POST /:id/takeoff": { permission: "quotes.create", handler: (ctx, request) => svc.startTakeoff(ctx, request.params.id!) },
  // A Variation of the job's main quote (docs/quotations-block.md "Variations").
  "POST /:id/variations": { permission: "quotes.create", handler: (ctx, request) => svc.createVariation(ctx, request.params.id!, variationSchema.parse(request.body ?? {})) },
  "POST /:id/reopen": { permission: "quotes.create", handler: (ctx, request) => svc.reopenQuote(ctx, request.params.id!) },
  "POST /:id/accept": { permission: "quotes.send", handler: (ctx, request) => svc.acceptQuote(ctx, request.params.id!, acceptSchema.parse(request.body ?? {})) },
  "POST /:id/decline": { permission: "quotes.send", handler: (ctx, request) => svc.declineQuote(ctx, request.params.id!, declineSchema.parse(request.body ?? {}).reason) },
  "POST /:id/withdraw": { permission: "quotes.send", handler: (ctx, request) => svc.withdrawQuote(ctx, request.params.id!) },
  // An accepted quote called off (docs/quotations-block.md "Voiding a quote"), like voiding an invoice.
  "POST /:id/void": { permission: "quotes.send", handler: (ctx, request) => svc.voidQuote(ctx, request.params.id!, voidSchema.parse(request.body ?? {})) },
};
