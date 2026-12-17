// Deleting reports (docs/recently-deleted.md): a deleted report waits in
// Settings › Recently deleted, where an Admin can put it back, until the
// clean-up removes it for good. Its number is never given out again.

import { conflict, notFound, requireCompany, requirePutBack, type CleanupItem, type DeletedItem, type InUseQuery, type JobAreaMoveHook, type LevelUsage, type PlaceUsageQuery, type RequestContext } from "@grid/core";
import { audit, db, namesById, purgeStoredFile, raiseNumberFloor, type Tx } from "@grid/db";
import { reportNumber } from "./service";

const MOD = "reports";

export async function deleteReport(ctx: RequestContext, reportId: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const report = await tx.report.findFirst({ where: { id: reportId, companyId, deletedAt: null }, select: { projectId: true, number: true, title: true, status: true } });
    if (!report) throw notFound("Report not found");
    await tx.report.update({ where: { id: reportId }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "Report", entityId: reportId, action: "deleted", diff: { number: reportNumber(report.number), title: report.title, status: report.status } });
  });
  return { id: reportId, deleted: true };
}

export async function restoreReport(ctx: RequestContext, reportId: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const report = await tx.report.findFirst({ where: { id: reportId, companyId, deletedAt: { not: null } }, select: { projectId: true, number: true, title: true } });
    if (!report) throw notFound("That report isn't in Recently deleted any more");
    const job = await tx.project.findFirst({ where: { id: report.projectId }, select: { deletedAt: true } });
    if (!job || job.deletedAt) throw conflict("This report's job is deleted too. Put the job back first.");
    await tx.report.update({ where: { id: reportId }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "Report", entityId: reportId, action: "restored_from_deleted", diff: { number: reportNumber(report.number), title: report.title } });
  });
  return { id: reportId, deletedAt: null };
}

/** Settings › Recently deleted: this business's deleted reports. */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("reports.delete")) return [];
  const rows = await db.report.findMany({
    where: { companyId: ctx.companyId, deletedAt: { not: null } },
    select: { id: true, projectId: true, number: true, title: true, deletedAt: true, deletedById: true },
    orderBy: { deletedAt: "desc" },
    take: 500,
  });
  const [names, jobs] = await Promise.all([
    namesById(rows.map((row) => row.deletedById)),
    db.project.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.projectId))] } }, select: { id: true, name: true } }),
  ]);
  const jobNames = new Map(jobs.map((job) => [job.id, job.name]));
  return rows.map((row) => ({
    group: "Reports",
    id: row.id,
    title: `${reportNumber(row.number)} ${row.title}`,
    detail: jobNames.get(row.projectId) ?? null,
    deletedAt: row.deletedAt!,
    deletedBy: row.deletedById ? (names.get(row.deletedById) ?? null) : null,
    restorePath: `/reports/${row.id}/restore`,
  }));
}

/** Removes reports that have been in Recently deleted long enough (rows only: photos belong to Photos). */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const reports = await db.report.findMany({ where: { deletedAt: { lt: options.before } }, select: { id: true, companyId: true, projectId: true, number: true, title: true }, take: 2000 });
  const items: CleanupItem[] = reports.map((report) => ({ companyId: report.companyId, kind: "deleted-report", label: `Report ${reportNumber(report.number)} ${report.title}`, refId: report.id, bytes: 0 }));
  if (options.dryRun || !reports.length) return items;
  await (await import("./pdf")).dropCache(reports.map((report) => report.id));
  await db.$transaction(async (tx) => {
    for (const report of reports) {
      await raiseNumberFloor(tx, report.companyId, "report", report.number);
      // Its sent versions' kept PDFs go too.
      for (const revision of await tx.reportRevision.findMany({ where: { reportId: report.id, pdfFileId: { not: null } }, select: { pdfFileId: true } })) await purgeStoredFile(tx, revision.pdfFileId!);
      await tx.report.delete({ where: { id: report.id } });
      await audit(tx, { blockId: MOD, actorId: null, companyId: report.companyId, projectId: report.projectId, entityType: "Report", entityId: report.id, action: "removed_for_good", diff: { number: reportNumber(report.number), title: report.title } });
    }
  });
  return items;
}

/** A job with a report isn't empty, so it can't be deleted (Recently deleted ones go with it). */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Project") return [];
  return [{ count: await db.report.count({ where: { projectId: query.entityId, deletedAt: null } }), one: "report", many: "reports" }];
}

export async function purgeProject(projectId: string): Promise<string[]> {
  const reports = await db.report.findMany({ where: { projectId }, select: { id: true, companyId: true, number: true } });
  await (await import("./pdf")).dropCache(reports.map((report) => report.id));
  const files = await db.reportRevision.findMany({ where: { report: { projectId }, pdfFileId: { not: null } }, select: { pdfFileId: true } });
  await db.$transaction(async (tx) => {
    for (const report of reports) await raiseNumberFloor(tx, report.companyId, "report", report.number);
    await tx.report.deleteMany({ where: { projectId } });
  });
  // The kept PDFs: the clean-up removes the files it's handed back.
  return files.map((file) => file.pdfFileId!);
}

export async function companyUsage(companyId: string): Promise<LevelUsage[]> {
  return [{ count: await db.report.count({ where: { companyId, deletedAt: null } }), one: "report", many: "reports" }];
}

export async function purgeCompany(companyId: string): Promise<void> {
  await db.report.deleteMany({ where: { companyId } });
  await db.reportTitle.deleteMany({ where: { companyId } });
  await db.reportSeverity.deleteMany({ where: { companyId } });
  await db.reportStandard.deleteMany({ where: { companyId } });
  await db.reportSettings.deleteMany({ where: { companyId } });
}

/** A floor moved (core jobAreaMove): report items filed to it follow. Issued items too (the place is the same room, just filed right). */
export const jobAreaMove: JobAreaMoveHook = {
  async places(projectId) {
    const rows = await db.reportItem.findMany({ where: { report: { projectId }, buildingId: { not: null } }, distinct: ["buildingId", "levelId"], select: { buildingId: true, levelId: true } });
    return rows.map((row) => ({ buildingId: row.buildingId!, levelId: row.levelId }));
  },
  async count(projectId, place) {
    const count = await db.reportItem.count({ where: { report: { projectId, deletedAt: null }, buildingId: place.buildingId, levelId: place.levelId } });
    return [{ count, one: "report item", many: "report items" }];
  },
  async move(tx, input) {
    const database = tx as Tx;
    const moved = await database.reportItem.updateMany({
      where: { report: { projectId: input.projectId }, buildingId: input.from.buildingId, levelId: input.from.levelId },
      data: { buildingId: input.to.buildingId, levelId: input.to.levelId },
    });
    return [{ count: moved.count, one: "report item", many: "report items" }];
  },
};

/** Report items filed to a building or level (any business, Recently deleted too), so only one never used is deleted. */
export async function placeUsage(query: PlaceUsageQuery): Promise<LevelUsage[]> {
  if (query.activeJobsOnly) return [];
  const place = query.levelId ? { levelId: query.levelId } : { buildingId: query.buildingId };
  return [{ count: await db.reportItem.count({ where: place }), one: "report item", many: "report items" }];
}
