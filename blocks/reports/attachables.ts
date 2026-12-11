// The job's reports that can go with an invoice (docs/invoices-block.md §3d,
// core jobAttachables hook): each sent report's latest version, as the
// client got it.

import type { JobAttachable, JobAttachablesHook, RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { reportNumber, revisionLetter } from "./service";

const GROUP = "Reports";
const PREFIX = "report:";

/** The title as it went out ({placeholders} filled), kept in the sent version. */
const sentTitle = (title: string, snapshot: unknown) => (snapshot as { title?: string } | null)?.title ?? title;

async function sentReportFiles(ctx: RequestContext, projectId: string) {
  if (!ctx.companyId || !ctx.permissions.has("reports.view")) return [];
  const reports = await db.report.findMany({
    where: { companyId: ctx.companyId, projectId, deletedAt: null, revision: { gt: 0 } },
    include: { revisions: { orderBy: { revision: "desc" }, take: 1 } },
    orderBy: { number: "asc" },
  });
  const rows = reports.flatMap((report) => {
    const latest = report.revisions[0];
    return latest?.pdfFileId ? [{ report, latest, fileId: latest.pdfFileId }] : [];
  });
  const files = await db.storedFile.findMany({ where: { id: { in: rows.map((row) => row.fileId) }, deletedAt: null, purgedAt: null }, select: { id: true, size: true } });
  const sizeOf = new Map(files.map((file) => [file.id, file.size]));
  return rows.flatMap((row) => (sizeOf.has(row.fileId) ? [{ ...row, size: sizeOf.get(row.fileId)! }] : []));
}

async function list(ctx: RequestContext, projectId: string): Promise<JobAttachable[]> {
  return (await sentReportFiles(ctx, projectId)).map(({ report, latest, size }) => ({
    itemId: `${PREFIX}${report.id}`,
    group: GROUP,
    title: `${reportNumber(report.number)} ${sentTitle(report.title, latest.snapshot)} (Rev ${revisionLetter(latest.revision)})`,
    detail: "Sent",
    kind: "pdf",
    thumbUrl: null,
    size,
    at: latest.sentAt,
  }));
}

async function file(ctx: RequestContext, projectId: string, itemId: string) {
  if (!itemId.startsWith(PREFIX)) return null;
  const row = (await sentReportFiles(ctx, projectId)).find((candidate) => candidate.report.id === itemId.slice(PREFIX.length));
  return row ? { fileId: row.fileId, name: `${reportNumber(row.report.number)} ${sentTitle(row.report.title, row.latest.snapshot)}` } : null;
}

export const jobAttachables: JobAttachablesHook = { list, file };

/** Who may download a kept report PDF: someone who can see reports in that business. */
export async function canReadReportFile(ctx: RequestContext, fileId: string): Promise<boolean> {
  if (!ctx.companyId || !ctx.permissions.has("reports.view")) return false;
  return !!(await db.reportRevision.findFirst({ where: { companyId: ctx.companyId, pdfFileId: fileId }, select: { id: true } }));
}
