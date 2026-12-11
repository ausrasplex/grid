import type { Routes } from "@grid/core";
import * as deleting from "./deleting";
import * as lists from "./lists";
import * as quoting from "./quoting";
import * as sending from "./sending";
import * as service from "./service";
import { emailAgainSchema, itemSchema, licenceSchema, makeQuoteSchema, sendSchema, templateSchema, newReportSchema, sectionListSchema, orderSchema, reportSchema, settingsSchema, severitySchema, standardRefListSchema, standardSchema, titleSchema } from "./validation";

// /api/reports/… (docs/reports-block.md)
export const routes: Routes = {
  // Settings › Reports: the lists, started with a set the first time anyone looks.
  "GET /titles": { permission: "reports.view", handler: (ctx, request) => lists.listTitles(ctx, request.query.get("all") === "1") },
  "POST /titles": { permission: "reports.settings", handler: (ctx, request) => lists.saveTitle(ctx, null, titleSchema.parse(request.body)) },
  // Saving a typed title to the list from a report item.
  "POST /titles/quick": { permission: "reports.edit", handler: (ctx, request) => lists.saveTitle(ctx, null, { name: titleSchema.parse(request.body).name }) },
  "PUT /titles/order": { permission: "reports.settings", handler: (ctx, request) => lists.reorder(ctx, "reportTitle", orderSchema.parse(request.body).ids) },
  "PUT /titles/:id": { permission: "reports.settings", handler: (ctx, request) => lists.saveTitle(ctx, request.params.id!, titleSchema.parse(request.body)) },

  "GET /severities": { permission: "reports.view", handler: (ctx, request) => lists.listSeverities(ctx, request.query.get("all") === "1") },
  "POST /severities": { permission: "reports.settings", handler: (ctx, request) => lists.saveSeverity(ctx, null, severitySchema.parse(request.body)) },
  "PUT /severities/order": { permission: "reports.settings", handler: (ctx, request) => lists.reorder(ctx, "reportSeverity", orderSchema.parse(request.body).ids) },
  "PUT /severities/:id": { permission: "reports.settings", handler: (ctx, request) => lists.saveSeverity(ctx, request.params.id!, severitySchema.parse(request.body)) },

  "GET /standards": { permission: "reports.view", handler: (ctx, request) => lists.listStandards(ctx, request.query.get("all") === "1") },
  "POST /standards": { permission: "reports.settings", handler: (ctx, request) => lists.saveStandard(ctx, null, standardSchema.parse(request.body)) },
  "PUT /standards/order": { permission: "reports.settings", handler: (ctx, request) => lists.reorder(ctx, "reportStandard", orderSchema.parse(request.body).ids) },
  "PUT /standards/:id": { permission: "reports.settings", handler: (ctx, request) => lists.saveStandard(ctx, request.params.id!, standardSchema.parse(request.body)) },
  // A Standards library Block, when one is on (nothing answers yet).
  "GET /standards/search": { permission: "reports.view", handler: (ctx, request) => service.searchStandards(ctx, request.query.get("text") ?? "", request.query.get("job")) },

  "GET /settings": { permission: "reports.view", handler: (ctx) => lists.reportSettings(ctx.companyId!) },
  "PUT /settings": { permission: "reports.settings", handler: (ctx, request) => lists.saveReportSettings(ctx, settingsSchema.parse(request.body)) },

  // A job's reports.
  "GET /jobs/:jobId": { permission: "reports.view", handler: (ctx, request) => service.listReports(ctx, request.params.jobId!) },
  "POST /jobs/:jobId": { permission: "reports.edit", handler: (ctx, request) => service.createReport(ctx, request.params.jobId!, newReportSchema.parse(request.body)) },
  "GET /jobs/:jobId/rooms": { permission: "reports.view", handler: (ctx, request) => service.roomSuggestions(ctx, request.params.jobId!) },

  // One report.
  "GET /:id": { permission: "reports.view", handler: async (ctx, request) => (await service.getReport(ctx, request.params.id!)).report },
  "PUT /:id": { permission: "reports.edit", handler: (ctx, request) => service.updateReport(ctx, request.params.id!, reportSchema.parse(request.body)) },
  "DELETE /:id": { permission: "reports.delete", handler: (ctx, request) => deleting.deleteReport(ctx, request.params.id!) },
  "POST /:id/restore": { permission: "reports.delete", handler: (ctx, request) => deleting.restoreReport(ctx, request.params.id!) },
  // The PDF: a sent version's kept PDF (?rev=A, else the latest), or the draft's preview. Inside Grid as page pictures.
  "GET /:id/pdf": { permission: "reports.view", handler: async (ctx, request) => (await import("./pdf")).reportPdf(ctx, request.params.id!, { revision: request.query.get("rev"), download: request.query.get("download") === "1" }) },
  "GET /:id/pdf/pages": { permission: "reports.view", handler: async (ctx, request) => (await import("./pdf")).reportPdfPages(ctx, request.params.id!, request.query.get("rev")) },
  "GET /:id/pdf/pages/:key/:name": { permission: "reports.view", handler: async (ctx, request) => (await import("./pdf")).reportPageResponse(ctx, request.params.id!, request.params.key!, request.params.name!) },
  // Sending (docs/reports-block.md "Sending").
  "POST /:id/send": { permission: "reports.issue", handler: (ctx, request) => sending.sendReport(ctx, request.params.id!, sendSchema.parse(request.body)) },
  "POST /:id/reopen": { permission: "reports.edit", handler: (ctx, request) => sending.reopenReport(ctx, request.params.id!) },
  "POST /:id/email": { permission: "reports.issue", handler: (ctx, request) => sending.emailAgain(ctx, request.params.id!, emailAgainSchema.parse(request.body)) },
  "PUT /:id/licence": { permission: "reports.edit", handler: (ctx, request) => sending.setLicence(ctx, request.params.id!, licenceSchema.parse(request.body).licenceId) },
  "PUT /:id/template": { permission: "reports.edit", handler: (ctx, request) => sending.setTemplate(ctx, request.params.id!, templateSchema.parse(request.body).templateId) },
  // Quote from a report: the items as lines to price (needs Quotes on and quotes.create, checked by Quotes).
  "GET /:id/quotes": { permission: "reports.view", handler: (ctx, request) => quoting.quotesFromReport(ctx, request.params.id!) },
  "POST /:id/quotes": { permission: "reports.view", handler: (ctx, request) => quoting.makeQuote(ctx, request.params.id!, makeQuoteSchema.parse(request.body)) },
  "PUT /:id/sections": { permission: "reports.edit", handler: (ctx, request) => service.setSections(ctx, request.params.id!, sectionListSchema.parse(request.body).sections) },
  "PUT /:id/standards": { permission: "reports.edit", handler: (ctx, request) => service.setStandards(ctx, request.params.id!, null, standardRefListSchema.parse(request.body).standards) },
  "POST /:id/items": { permission: "reports.edit", handler: (ctx, request) => service.addItem(ctx, request.params.id!, itemSchema.parse(request.body)) },
  "PUT /:id/items/order": { permission: "reports.edit", handler: (ctx, request) => service.reorderItems(ctx, request.params.id!, orderSchema.parse(request.body).ids) },

  // One item.
  "PUT /items/:itemId": { permission: "reports.edit", handler: (ctx, request) => service.updateItem(ctx, request.params.itemId!, itemSchema.parse(request.body)) },
  "DELETE /items/:itemId": { permission: "reports.edit", handler: (ctx, request) => service.removeItem(ctx, request.params.itemId!) },
  "PUT /:id/items/:itemId/standards": {
    permission: "reports.edit",
    handler: (ctx, request) => service.setStandards(ctx, request.params.id!, request.params.itemId!, standardRefListSchema.parse(request.body).standards),
  },
};
