// HTTP routes, mounted at /api/invoices.
import { requireCompany, type Routes } from "@grid/core";
import * as svc from "./service";
import * as pdf from "./pdf";
import { approveSchema, attachmentsSchema, createSchema, materialLinesSchema, paymentSchema, receiptSchema, sendAgainSchema, settingsSchema, updateSchema, voidSchema, type ListTabInput } from "./validation";

const TABS = new Set(["drafts", "waiting", "unpaid", "overdue", "paid", "all"]);

export const routes: Routes = {
  "GET /": {
    permission: "invoices.view",
    handler: (ctx, request) => {
      const tab = request.query.get("tab") ?? "all";
      return svc.listInvoices(ctx, { tab: (TABS.has(tab) ? tab : "all") as ListTabInput, q: request.query.get("q") ?? undefined, projectId: request.query.get("job") ?? undefined });
    },
  },
  "POST /": { permission: "invoices.create", handler: (ctx, request) => svc.createForJob(ctx, createSchema.parse(request.body)) },

  // Settings › Invoicing
  "GET /settings": { permission: "invoices.view", handler: (ctx) => svc.getSettings(ctx) },
  "PUT /settings": { permission: "invoices.settings", handler: (ctx, request) => svc.saveSettings(ctx, settingsSchema.parse(request.body)) },

  "GET /:id": { permission: "invoices.view", handler: (ctx, request) => svc.getInvoice(ctx, request.params.id!) },
  "PUT /:id": { permission: "invoices.create", handler: (ctx, request) => svc.updateDraft(ctx, request.params.id!, updateSchema.parse(request.body)) },
  // Materials as new lines, priced for this invoice's job and client (Materials part 5 step 3).
  "POST /:id/material-lines": { permission: "invoices.create", handler: (ctx, request) => svc.materialLines(ctx, request.params.id!, materialLinesSchema.parse(request.body)) },
  // Attachments (docs/invoices-block.md §3d): what the job has, and the draft's picks in order.
  "GET /:id/attachable": { permission: "invoices.create", handler: async (ctx, request) => (await import("./attachments")).attachableItems(ctx, request.params.id!) },
  "PUT /:id/attachments": { permission: "invoices.create", handler: async (ctx, request) => (await import("./attachments")).setAttachments(ctx, request.params.id!, attachmentsSchema.parse(request.body)) },
  // The files link: turn it off, or a new one (the old one stops).
  "POST /:id/files-link/off": {
    permission: "invoices.send",
    handler: async (ctx, request) => {
      await (await import("./files-link")).turnOffLink(ctx, request.params.id!);
      return svc.getInvoice(ctx, request.params.id!);
    },
  },
  "POST /:id/files-link/new": {
    permission: "invoices.send",
    handler: async (ctx, request) => {
      await (await import("./files-link")).newLink(ctx, request.params.id!);
      return svc.getInvoice(ctx, request.params.id!);
    },
  },
  // Drafts (invoices.create) and voided invoices (invoices.delete, Owners): deleting.ts checks which.
  "DELETE /:id": { permission: "invoices.view", handler: async (ctx, request) => (await import("./deleting")).deleteInvoice(ctx, request.params.id!) },
  "POST /:id/restore": { permission: "invoices.delete", handler: async (ctx, request) => (await import("./deleting")).restoreInvoice(ctx, request.params.id!) },
  "POST /:id/approve": { permission: "invoices.send", handler: (ctx, request) => svc.approveInvoice(ctx, request.params.id!, approveSchema.parse(request.body)) },
  "POST /:id/retry": { permission: "invoices.send", handler: (ctx, request) => svc.retryExternal(ctx, request.params.id!) },
  "POST /:id/payments": { permission: "invoices.send", handler: (ctx, request) => svc.addPayment(ctx, request.params.id!, paymentSchema.parse(request.body)) },
  "DELETE /:id/payments/:paymentId": { permission: "invoices.send", handler: (ctx, request) => svc.deletePayment(ctx, request.params.id!, request.params.paymentId!) },
  // Receipts (paid invoices): send it (again) by hand, or download it. The automatic one is receipts.ts' autoReceipt.
  "POST /:id/receipt": {
    permission: "invoices.send",
    handler: async (ctx, request) => {
      await (await import("./receipts")).sendReceipt(requireCompany(ctx), request.params.id!, ctx.userId, receiptSchema.parse(request.body ?? {}));
      return svc.getInvoice(ctx, request.params.id!);
    },
  },
  // Send again (docs/invoices-block.md §3c): a copy, or a reminder when it's overdue.
  "POST /:id/send-again": {
    permission: "invoices.send",
    handler: async (ctx, request) => {
      await (await import("./resend")).sendAgain(ctx, request.params.id!, sendAgainSchema.parse(request.body ?? {}));
      return svc.getInvoice(ctx, request.params.id!);
    },
  },
  "GET /:id/receipt/pdf": { permission: "invoices.view", handler: async (ctx, request) => (await import("./receipts")).receiptPdf(requireCompany(ctx), request.params.id!) },
  "POST /:id/void": { permission: "invoices.send", handler: (ctx, request) => svc.voidInvoice(ctx, request.params.id!, voidSchema.parse(request.body ?? {})) },

  // The PDF (?download=1), and its pages as pictures for showing it inside Grid
  "GET /:id/pdf": { permission: "invoices.view", handler: (ctx, request) => pdf.invoicePdf(ctx, request.params.id!, request.query.get("download") === "1") },
  "GET /:id/pdf/pages": { permission: "invoices.view", handler: (ctx, request) => pdf.invoicePdfPages(ctx, request.params.id!) },
  "GET /:id/pdf/pages/:key/:name": { permission: "invoices.view", handler: (ctx, request) => pdf.invoicePageResponse(ctx, request.params.id!, request.params.key!, request.params.name!) },
};
