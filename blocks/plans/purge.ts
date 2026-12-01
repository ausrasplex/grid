// Deleting a business (docs/roadmap.md "Deleting a business"): plan sheets, their revisions and the zoom tiles.
// companyUsage is shown before someone deletes it; purgeCompany runs in the
// storage clean-up once Recently deleted has run out. Files go afterwards
// (the clean-up removes every StoredFile of the business), so only rows here.

import type { InUseQuery, LevelUsage } from "@grid/core";
import { db } from "@grid/db";
import { removeTiles } from "./pdf";

export async function companyUsage(companyId: string): Promise<LevelUsage[]> {
  return [{ count: await db.planSheet.count({ where: { companyId, deletedAt: null, purgedAt: null } }), one: "plan sheet", many: "plan sheets" }];
}

export async function purgeCompany(companyId: string): Promise<void> {
  const sheets = await db.planSheet.findMany({ where: { companyId }, select: { versions: { select: { id: true } } } });
  for (const sheet of sheets) for (const version of sheet.versions) await removeTiles(version.id);
  await db.planShare.deleteMany({ where: { companyId } });
  // Revisions go with each sheet (cascade).
  await db.planSheet.deleteMany({ where: { companyId } });
}

/** A deleted job, for good: its sheets, revisions, layers and tiles; the uploaded files go after. */
export async function purgeProject(projectId: string): Promise<string[]> {
  const sheets = await db.planSheet.findMany({ where: { projectId }, select: { id: true, versions: { select: { id: true, fileId: true } } } });
  for (const sheet of sheets) for (const version of sheet.versions) await removeTiles(version.id);
  const sheetIds = sheets.map((sheet) => sheet.id);
  await db.$transaction(async (tx) => {
    await tx.planLayer.deleteMany({ where: { sheetId: { in: sheetIds } } });
    await tx.planShare.deleteMany({ where: { projectId } });
    // Revisions go with each sheet (cascade).
    await tx.planSheet.deleteMany({ where: { projectId } });
  });
  return [...new Set(sheets.flatMap((sheet) => sheet.versions.map((version) => version.fileId)))];
}

/**
 * What this Block holds for a job, so only an empty job can be deleted (docs/stage-2-projects.md "Deleting a job").
 */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Project") return [];
  // What's in Recently deleted goes with the job when it's removed for good, so only live things count.
  const live = query.includeDeleted ? {} : { deletedAt: null };
  return [{ count: await db.planSheet.count({ where: { projectId: query.entityId, ...live } }), one: "plan sheet", many: "plan sheets" }];
}
