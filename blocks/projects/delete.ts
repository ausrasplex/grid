// Deleting a job (docs/stage-2-projects.md "Deleting a job", changed Dec
// 2026). Only for a job set up by mistake: one with nothing in it. A job with
// work in it can only be finished and archived, never deleted. Checked here
// on the server:
//   - only `projects.delete` (Owners only by default)
//   - only the business running it, and only if no other business is on it
//   - only an empty job, at any status: no photos, notes, plans, documents,
//     handover lines, quotes, invoices, booked or done visits, or ticked
//     checklist items. Every Block answers through its `inUse` hook. What's
//     already in Recently deleted doesn't count: it goes with the job
//   - the person types the job's number (or name) and it must match
//   - it goes to Recently deleted first (Settings › Recently deleted): hidden
//     from everyone straight away, and an Admin can put it back until
//     Recently deleted runs out (Storage settings, 30 days by default); only
//     then does the nightly clean-up remove it for good, through every
//     Block's `purgeProject` hook
// Every step is written to the activity log.

import "server-only";
import { badRequest, conflict, forbidden, notFound, requireCompany, requirePutBack, usageWords, whatUses, type DeletedItem, type RequestContext } from "@grid/core";
import { audit, db, getStorageSettings, namesById, type Prisma } from "@grid/db";
import { syncSite } from "./service";

const MOD = "projects";
const DAY = 86_400_000;
const VISIBLE: Prisma.ProjectCompanyWhereInput["status"] = { in: ["ACTIVE", "COMPLETED"] };
const JOB_LABEL = "Job no.";
/** Quoting jobs belong to their quote: they go to Recently deleted, and come back, with it. */
const QUOTE_HELD = ["QUOTING", "NOT_WON"];
/** The host's job number, from its references. */
const numberOf = (references: { companyId: string; label: string; value: string }[], companyId: string) =>
  references.find((reference) => reference.companyId === companyId && reference.label === JOB_LABEL)?.value ?? null;

/** What has to be typed: the job number if it has one, otherwise its name. */
export const confirmWord = (project: { jobNumber: string | null; name: string }) => project.jobNumber || project.name;
const tidy = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * What's in the job: "3 photos", "1 quote". Empty means it can be deleted.
 * Things already in Recently deleted don't count: they're removed with the
 * job when it goes for good.
 */
async function contents(companyId: string, projectId: string): Promise<string[]> {
  const lines = await whatUses({ companyId, entityType: "Project", entityId: projectId, includeDeleted: false });
  return lines.map((line) => usageWords([line]));
}

/** The job, if this business may delete it, or the reason it can't. */
async function deletable(tx: Prisma.TransactionClient | typeof db, companyId: string, projectId: string) {
  const project = await tx.project.findFirst({
    where: { id: projectId, deletedAt: null, companies: { some: { companyId, status: VISIBLE } } },
    include: { companies: { select: { companyId: true, status: true } }, references: true },
  });
  if (!project) throw notFound("Job not found");
  if (project.hostCompanyId !== companyId) throw forbidden("Only the business running this job can delete it");
  if (QUOTE_HELD.includes(project.status)) throw conflict("This job holds a quote's take-off. It goes with the quote: delete the quote instead.");
  if (project.companies.some((link) => link.companyId !== companyId && link.status !== "REMOVED")) throw conflict("Another business is on this job, so it can't be deleted.");
  return project;
}

/** For the Delete box: what has to be typed, and anything in the job that stops it being deleted. */
export async function deleteCheck(ctx: RequestContext, projectId: string) {
  const companyId = requireCompany(ctx);
  const project = await deletable(db, companyId, projectId);
  const [inside, settings] = await Promise.all([contents(companyId, projectId), getStorageSettings()]);
  return { word: confirmWord({ jobNumber: numberOf(project.references, companyId), name: project.name }), inside, deletedDays: settings.deletedDays };
}

export async function deleteProject(ctx: RequestContext, projectId: string, typed: string) {
  const companyId = requireCompany(ctx);
  const inside = await contents(companyId, projectId);
  if (inside.length) throw conflict(`Only an empty job can be deleted, and this one has ${inside.join(", ")}. Finish and archive it instead.`);
  const removedAt = await db.$transaction(async (tx) => {
    const project = await deletable(tx, companyId, projectId);
    const jobNumber = numberOf(project.references, companyId);
    const word = confirmWord({ jobNumber, name: project.name });
    if (tidy(typed) !== tidy(word)) throw badRequest(`Type ${word} exactly to delete this job`);
    const removedAt = new Date();
    await tx.project.update({ where: { id: projectId }, data: { deletedAt: removedAt, deletedById: ctx.userId } });
    await syncSite(tx, project.siteId, companyId, ctx.userId);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId, entityType: "Project", entityId: projectId, action: "deleted", diff: { name: project.name, jobNumber } });
    return removedAt;
  });
  const { deletedDays } = await getStorageSettings();
  return { id: projectId, deletedAt: removedAt, goneForGoodAfter: new Date(removedAt.getTime() + deletedDays * DAY) };
}

/**
 * A quote is being deleted and its Quoting job goes with it (quotes Block).
 * The quote checks the job has nothing else in it first. Same time as the
 * quote, so putting the quote back brings this job back too.
 */
export async function deleteQuotingJob(tx: Prisma.TransactionClient, ctx: RequestContext, projectId: string, removedAt: Date) {
  const companyId = requireCompany(ctx);
  const project = await tx.project.findFirst({ where: { id: projectId, hostCompanyId: companyId, deletedAt: null, status: { in: ["QUOTING", "NOT_WON"] } } });
  if (!project) return;
  await tx.project.update({ where: { id: projectId }, data: { deletedAt: removedAt, deletedById: ctx.userId } });
  await syncSite(tx, project.siteId, companyId, ctx.userId);
  await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId, entityType: "Project", entityId: projectId, action: "deleted", diff: { name: project.name, withQuote: true } });
}

/** Putting a quote back: its Quoting job, if it went to Recently deleted with it. */
export async function restoreQuotingJob(tx: Prisma.TransactionClient, ctx: RequestContext, projectId: string, deletedAt: Date) {
  const companyId = requireCompany(ctx);
  const project = await tx.project.findFirst({ where: { id: projectId, hostCompanyId: companyId, deletedAt, status: { in: ["QUOTING", "NOT_WON"] } } });
  if (!project) return;
  await tx.project.update({ where: { id: projectId }, data: { deletedAt: null, deletedById: null } });
  await syncSite(tx, project.siteId, companyId, ctx.userId);
  await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId, entityType: "Project", entityId: projectId, action: "restored_from_deleted", diff: { name: project.name, withQuote: true } });
}

/** Settings › Recently deleted: this business's deleted jobs (not Quoting jobs, which come back with their quote). */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("projects.delete")) return [];
  const companyId = ctx.companyId;
  const rows = await db.project.findMany({
    where: { hostCompanyId: companyId, deletedAt: { not: null }, status: { notIn: ["QUOTING", "NOT_WON"] } },
    select: { id: true, name: true, clientName: true, deletedAt: true, deletedById: true, references: true },
    orderBy: { deletedAt: "desc" },
    take: 500,
  });
  const names = await namesById(rows.map((row) => row.deletedById));
  return rows.map((row) => ({
    group: "Jobs",
    id: row.id,
    title: [numberOf(row.references, companyId), row.name].filter(Boolean).join(" "),
    detail: row.clientName,
    deletedAt: row.deletedAt!,
    deletedBy: names.get(row.deletedById ?? "") ?? null,
    restorePath: `/projects/${row.id}/undelete`,
  }));
}

/** Out of Recently deleted, back as it was. Its client must be there (not deleted) to come back to. */
export async function undeleteProject(ctx: RequestContext, projectId: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const project = await tx.project.findFirst({ where: { id: projectId, hostCompanyId: companyId, deletedAt: { not: null } } });
    if (!project) throw notFound("That job isn't in Recently deleted any more");
    if (QUOTE_HELD.includes(project.status)) throw conflict("This Quoting job comes back with its quote: put the quote back instead.");
    if (project.clientId && !(await tx.client.findFirst({ where: { id: project.clientId, deletedAt: null }, select: { id: true } })))
      throw conflict("This job's client is deleted too. Put the client back first.");
    if (await tx.site.findFirst({ where: { id: project.siteId, deletedAt: { not: null } }, select: { id: true } }))
      throw conflict("This job's site is deleted too. Put the site back first.");
    await tx.project.update({ where: { id: projectId }, data: { deletedAt: null, deletedById: null } });
    await syncSite(tx, project.siteId, companyId, ctx.userId);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId, entityType: "Project", entityId: projectId, action: "restored_from_deleted", diff: { name: project.name } });
  });
  return { id: projectId, deletedAt: null };
}

/**
 * For the nightly clean-up: jobs deleted before `before` (any business). No
 * access check. A Quoting job waits while its quote is still in Recently
 * deleted (it goes the night after the quote does).
 */
export async function jobsToPurge(before: Date) {
  const rows = await db.project.findMany({
    where: { deletedAt: { lt: before } },
    select: { id: true, name: true, status: true, hostCompanyId: true, deletedAt: true, references: true },
    take: 100,
  });
  const waiting = new Set<string>();
  for (const row of rows) {
    if (!QUOTE_HELD.includes(row.status)) continue;
    const lines = await whatUses({ companyId: row.hostCompanyId, entityType: "Project", entityId: row.id, includeDeleted: true });
    if (lines.some((line) => line.blockId === "quotes")) waiting.add(row.id);
  }
  return rows.filter((row) => !waiting.has(row.id)).map(({ references, status: _status, ...row }) => ({ ...row, jobNumber: numberOf(references, row.hostCompanyId) }));
}
