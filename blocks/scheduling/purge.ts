// Visits and settings are rows only (no files). Visits go with a deleted
// job; everything goes with a deleted business. (Time off is core's Leave,
// removed by the companies Block.)

import type { InUseQuery, LevelUsage } from "@grid/core";
import { db } from "@grid/db";

export async function companyUsage(companyId: string): Promise<LevelUsage[]> {
  return [{ count: await db.visit.count({ where: { companyId, status: { not: "CANCELLED" } } }), one: "booked visit", many: "booked visits" }];
}

export async function purgeProject(projectId: string): Promise<string[]> {
  await db.visit.deleteMany({ where: { projectId } });
  return [];
}

export async function purgeCompany(companyId: string): Promise<void> {
  await db.visit.deleteMany({ where: { companyId } });
  await db.schedulingSettings.deleteMany({ where: { companyId } });
  await db.schedulingUserSettings.deleteMany({ where: { companyId } });
}

/**
 * What this Block holds for a job, so only an empty job can be deleted (docs/stage-2-projects.md "Deleting a job").
 */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Project") return [];
  // What's in Recently deleted goes with the job when it's removed for good, so only live things count.
  const live = query.includeDeleted ? {} : { deletedAt: null };
  // Booked and done visits count; a cancelled one was never work on the job.
  return [{ count: await db.visit.count({ where: { projectId: query.entityId, status: { not: "CANCELLED" }, ...live } }), one: "visit", many: "visits" }];
}
