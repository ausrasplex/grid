// Deleting a visit, putting it back, and removing it for good
// (docs/recently-deleted.md, docs/scheduling-block.md "Deleting a visit").
//
//   Delete    `scheduling.visits.delete`, Owners only by default. For a visit
//             booked by mistake: Cancel is still the everyday way to call one
//             off (it stays on the job as history). A deleted visit leaves
//             the Schedule, the job, Home and the clash and busy-day
//             warnings.
//   Put back  an Owner, from Settings › Recently deleted, while its job is
//             still there. It isn't checked for clashes again.
//   For good  the nightly clean-up, once Recently deleted runs out.

import "server-only";
import { conflict, notFound, requireCompany, requirePutBack, type CleanupItem, type DeletedItem, type RequestContext } from "@grid/core";
import { audit, db, namesById } from "@grid/db";

const MOD = "scheduling";

const when = (startsAt: Date) => startsAt.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export async function deleteVisit(ctx: RequestContext, visitId: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const visit = await tx.visit.findFirst({ where: { id: visitId, companyId, deletedAt: null }, select: { projectId: true, label: true, startsAt: true, status: true } });
    if (!visit) throw notFound("Visit not found");
    await tx.visit.update({ where: { id: visitId }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: visit.projectId, entityType: "Visit", entityId: visitId, action: "deleted", diff: { when: when(visit.startsAt), label: visit.label, status: visit.status } });
  });
  return { id: visitId, deleted: true };
}

export async function restoreVisit(ctx: RequestContext, visitId: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const visit = await tx.visit.findFirst({ where: { id: visitId, companyId, deletedAt: { not: null } }, select: { projectId: true, label: true, startsAt: true } });
    if (!visit) throw notFound("That visit isn't in Recently deleted any more");
    const job = await tx.project.findFirst({ where: { id: visit.projectId }, select: { deletedAt: true } });
    if (!job || job.deletedAt) throw conflict("This visit's job is deleted too. Put the job back first.");
    await tx.visit.update({ where: { id: visitId }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: visit.projectId, entityType: "Visit", entityId: visitId, action: "restored_from_deleted", diff: { when: when(visit.startsAt), label: visit.label } });
  });
  return { id: visitId, deletedAt: null };
}

/** Settings › Recently deleted: this business's deleted visits. */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("scheduling.visits.delete")) return [];
  const rows = await db.visit.findMany({
    where: { companyId: ctx.companyId, deletedAt: { not: null } },
    select: { id: true, projectId: true, label: true, startsAt: true, status: true, deletedAt: true, deletedById: true },
    orderBy: { deletedAt: "desc" },
    take: 500,
  });
  const [names, jobs] = await Promise.all([
    namesById(rows.map((row) => row.deletedById)),
    db.project.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.projectId))] } }, select: { id: true, name: true } }),
  ]);
  const jobNames = new Map(jobs.map((job) => [job.id, job.name]));
  const statusWords: Record<string, string> = { BOOKED: "Booked", DONE: "Done", CANCELLED: "Cancelled" };
  return rows.map((row) => ({
    group: "Visits",
    id: row.id,
    title: [when(row.startsAt), row.label].filter(Boolean).join(" · "),
    detail: [statusWords[row.status], jobNames.get(row.projectId)].filter(Boolean).join(" · "),
    deletedAt: row.deletedAt!,
    deletedBy: names.get(row.deletedById ?? "") ?? null,
    restorePath: `/scheduling/visits/${row.id}/restore`,
  }));
}

/** The nightly clean-up: deleted visits, once Recently deleted has run out. */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const visits = await db.visit.findMany({ where: { deletedAt: { lt: options.before } }, select: { id: true, companyId: true, projectId: true, label: true, startsAt: true }, take: 2000 });
  const items: CleanupItem[] = visits.map((visit) => ({ companyId: visit.companyId, kind: "deleted-visit", label: `Visit ${[when(visit.startsAt), visit.label].filter(Boolean).join(" ")}`, refId: visit.id, bytes: 0 }));
  if (options.dryRun || !visits.length) return items;
  await db.$transaction(async (tx) => {
    await tx.visit.deleteMany({ where: { id: { in: visits.map((visit) => visit.id) } } });
    for (const visit of visits) {
      await audit(tx, { blockId: MOD, actorId: null, companyId: visit.companyId, projectId: visit.projectId, entityType: "Visit", entityId: visit.id, action: "removed_for_good", diff: { when: when(visit.startsAt), label: visit.label } });
    }
  });
  return items;
}
