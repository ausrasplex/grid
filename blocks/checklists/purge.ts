// Checklist items are rows only (no files). They go with a deleted job,
// and with a deleted business.

import type { InUseQuery, LevelUsage } from "@grid/core";
import { db } from "@grid/db";

export async function purgeProject(projectId: string): Promise<string[]> {
  await db.checklistItem.deleteMany({ where: { projectId } });
  return [];
}

export async function purgeCompany(companyId: string): Promise<void> {
  await db.checklistItem.deleteMany({ where: { companyId } });
}

/**
 * What this Block holds for a job, so only an empty job can be deleted (docs/stage-2-projects.md "Deleting a job").
 */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Project") return [];
  // Unticked items are just a to-do list: only ticked ones are work done.
  return [{ count: await db.checklistItem.count({ where: { projectId: query.entityId, doneAt: { not: null } } }), one: "ticked checklist item", many: "ticked checklist items" }];
}
