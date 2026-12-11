// Deleting a job or a business (docs/roadmap.md "Deleting a business",
// docs/stage-2-projects.md "Deleting a job"): handover lines, settings,
// links and the cached PDFs. Materials and their photos belong to Materials.

import type { InUseQuery, LevelUsage } from "@grid/core";
import { db } from "@grid/db";
import { dropCache } from "./pdf";

export async function companyUsage(companyId: string): Promise<LevelUsage[]> {
  const jobs = await db.handoverItem.groupBy({ by: ["projectId"], where: { companyId } });
  return [{ count: jobs.length, one: "job handover list", many: "job handover lists" }];
}

export async function purgeCompany(companyId: string): Promise<void> {
  const jobs = await db.handoverSettings.findMany({ where: { companyId }, select: { projectId: true } });
  const lists = await db.handoverItem.groupBy({ by: ["projectId"], where: { companyId } });
  for (const projectId of new Set([...jobs, ...lists].map((row) => row.projectId))) await dropCache(projectId);
  await db.handoverShare.deleteMany({ where: { companyId } });
  await db.handoverItem.deleteMany({ where: { companyId } });
  await db.handoverSettings.deleteMany({ where: { companyId } });
  await db.handoverCompanySettings.deleteMany({ where: { companyId } });
}

/** A deleted job, for good. Returns its cover picture so the clean-up removes it. */
export async function purgeProject(projectId: string): Promise<string[]> {
  const settings = await db.handoverSettings.findUnique({ where: { projectId }, select: { coverFileId: true } });
  await dropCache(projectId);
  await db.$transaction(async (tx) => {
    await tx.handoverShare.deleteMany({ where: { projectId } });
    await tx.handoverItem.deleteMany({ where: { projectId } });
    await tx.handoverSettings.deleteMany({ where: { projectId } });
  });
  return settings?.coverFileId ? [settings.coverFileId] : [];
}

/**
 * What this Block holds for a job, so only an empty job can be deleted (docs/stage-2-projects.md "Deleting a job").
 */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Project") return [];
  return [{ count: await db.handoverItem.count({ where: { projectId: query.entityId } }), one: "handover line", many: "handover lines" }];
}

/** The rooms on a job's handover list, most lines first (core jobRooms hook: suggestions for a Reports item's room). */
export async function jobRooms(companyId: string, projectId: string): Promise<string[]> {
  const rooms = await db.handoverItem.groupBy({ by: ["room"], where: { companyId, projectId, room: { not: null } }, _count: { _all: true } });
  return rooms.sort((first, second) => second._count._all - first._count._all).map((row) => row.room!);
}
