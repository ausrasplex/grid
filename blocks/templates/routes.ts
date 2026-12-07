// HTTP routes, mounted at /api/templates.
import { createElement } from "react";
import { requireCompany, type Routes } from "@grid/core";
import * as documents from "./documents";
import { renderPdf, toHtml } from "./render";
import { SampleDocument } from "./sample";
import * as svc from "./service";
import { createTemplateSchema, downloadFontSchema, fontValueSchema, previewSchema, templateContentSchema, templateDetailsSchema, testEmailSchema, themeSchema } from "./validation";

const manage = "templates.manage";

export const routes: Routes = {
  "GET /theme": { handler: (ctx) => svc.getTheme(ctx) },
  // What documents look like with the current branding.
  "GET /sample.pdf": {
    handler: async (ctx) => {
      const theme = await svc.themeFor(requireCompany(ctx));
      const pdf = await renderPdf(await toHtml(createElement(SampleDocument, { theme })), { footer: theme.footerText ?? "" });
      return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="sample.pdf"' } });
    },
  },
  "PUT /theme": { permission: "templates.theme.manage", handler: (ctx, request) => svc.updateTheme(ctx, themeSchema.parse(request.body)) },

  // Settings › Document templates (docs/templates-block.md "Template editor").
  // Fonts (docs/templates-block.md "Fonts"), shared by every business on the server.
  "GET /fonts": { permission: "templates.view", handler: async () => (await import("./fonts")).listFonts() },
  "GET /fonts/google": { permission: "templates.view", handler: async () => (await import("./fonts")).googleFonts() },
  "GET /fonts/preview": {
    permission: "templates.view",
    handler: async (_ctx, request) => {
      const weight = Number(request.query.get("weight"));
      const style = Number.isInteger(weight) && weight >= 100 && weight <= 900 ? { weight, italic: request.query.get("italic") === "1" } : undefined;
      return (await import("./fonts")).fontPreviewFile(fontValueSchema.parse(request.query.get("font")), style);
    },
  },
  "POST /fonts/google": {
    permission: "templates.manage",
    handler: async (ctx, request) => (await import("./fonts")).downloadGoogleFont(ctx, downloadFontSchema.parse(request.body).family),
  },
  "DELETE /fonts/:id": { permission: "templates.manage", handler: async (ctx, request) => (await import("./fonts")).removeDownloadedFont(ctx, request.params.id!) },
  // ?kind=email: Settings › Email templates (docs/templates-block.md "Email templates").
  "GET /documents": { permission: "templates.view", handler: (ctx, request) => documents.listTemplates(ctx, request.query.get("kind") === "email" ? "email" : "document") },
  "POST /documents": { permission: manage, handler: (ctx, request) => documents.createTemplate(ctx, createTemplateSchema.parse(request.body)) },
  "GET /documents/kit/:docType": { permission: "templates.view", handler: (ctx, request) => documents.editorKit(ctx, request.params.docType!) },
  "POST /documents/preview": {
    permission: "templates.view",
    handler: (ctx, request) => documents.previewTemplate(ctx, { ...previewSchema.parse(request.body), format: "html" }),
  },
  "POST /documents/preview/pages": { permission: "templates.view", handler: (ctx, request) => documents.previewPages(ctx, previewSchema.parse(request.body)) },
  "GET /documents/preview/pages/:key/:name": { permission: "templates.view", handler: (ctx, request) => documents.previewPageResponse(ctx, request.params.key!, request.params.name!) },
  "GET /documents/:id": { permission: "templates.view", handler: (ctx, request) => documents.getTemplate(ctx, request.params.id!) },
  "PATCH /documents/:id": { permission: manage, handler: (ctx, request) => documents.updateTemplateDetails(ctx, request.params.id!, templateDetailsSchema.parse(request.body)) },
  "DELETE /documents/:id": { permission: manage, handler: (ctx, request) => documents.deleteTemplate(ctx, request.params.id!) },
  "PUT /documents/:id/draft": { permission: manage, handler: (ctx, request) => documents.saveDraft(ctx, request.params.id!, templateContentSchema.parse(request.body)) },
  "DELETE /documents/:id/draft": { permission: manage, handler: (ctx, request) => documents.discardDraft(ctx, request.params.id!) },
  "POST /documents/:id/save": { permission: manage, handler: (ctx, request) => documents.saveVersion(ctx, request.params.id!, templateContentSchema.parse(request.body)) },
  "GET /documents/:id/versions/:versionId": { permission: "templates.view", handler: (ctx, request) => documents.versionContent(ctx, request.params.id!, request.params.versionId!) },
  "POST /documents/:id/test": {
    permission: "templates.view",
    handler: async (ctx, request) => (await import("./emails")).sendTestEmail(ctx, request.params.id!, testEmailSchema.parse(request.body)),
  },
  "POST /documents/:id/restore/:versionId": { permission: manage, handler: (ctx, request) => documents.restoreVersion(ctx, request.params.id!, request.params.versionId!) },
};
