// The report document type (`reports.report`), registered in block.ts and
// loaded by the templates Block when it draws a report or opens the editor
// (docs/reports-block.md "The PDF").

import { requireCompany, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import type { DocumentTypeParts } from "@grid/block-templates/types";
import { reportElements } from "./elements";
import { reportStarters } from "./starters";
import { REPORT_PLACEHOLDERS, reportValues, sampleReport, type ReportDocData } from "./values";

export const reportParts: DocumentTypeParts<ReportDocData> = {
  placeholders: REPORT_PLACEHOLDERS,
  elements: reportElements,
  starters: reportStarters,
  sample: sampleReport,
  values: reportValues,
  title: (data) => [data.number, data.revision && !data.draft ? `Rev ${data.revision}` : null, data.title].filter(Boolean).join(" "),
  watermark: (data) => (data.draft ? "DRAFT" : null),
  // A real report for the editor's preview: as last sent, or the draft as it stands.
  load: async (ctx: RequestContext, recordId: string) => (await import("../pdf")).reportDocData(ctx, recordId),
  recent: async (ctx: RequestContext) => {
    const companyId = requireCompany(ctx);
    const reports = await db.report.findMany({ where: { companyId, deletedAt: null }, orderBy: { updatedAt: "desc" }, take: 12, select: { id: true, number: true, title: true } });
    return reports.map((report) => ({ id: report.id, label: `R-${report.number} · ${report.title}` }));
  },
};
