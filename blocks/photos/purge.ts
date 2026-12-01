// Deleting a business (docs/roadmap.md "Deleting a business"): job photos, notes and comments.
// companyUsage is shown before someone deletes it; purgeCompany runs in the
// storage clean-up once Recently deleted has run out. Files go afterwards
// (the clean-up removes every StoredFile of the business), so only rows here.

import type { InUseQuery, LevelUsage } from "@grid/core";
import { db } from "@grid/db";

export async function companyUsage(companyId: string): Promise<LevelUsage[]> {
  const [photos, notes] = await Promise.all([
    db.jobPhoto.count({ where: { companyId, deletedAt: null } }),
    db.jobNote.count({ where: { companyId, deletedAt: null } }),
  ]);
  return [
    { count: photos, one: "photo", many: "photos" },
    { count: notes, one: "note", many: "notes" },
  ];
}

export async function purgeCompany(companyId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.photoComment.deleteMany({ where: { companyId } });
    await tx.jobPhoto.deleteMany({ where: { companyId } });
    await tx.jobNote.deleteMany({ where: { companyId } });
  });
}

/** A deleted job, for good: its photos, notes and comments; the photos' files go after. */
export async function purgeProject(projectId: string): Promise<string[]> {
  const photos = await db.jobPhoto.findMany({ where: { projectId }, select: { fileId: true } });
  await db.$transaction(async (tx) => {
    await tx.photoComment.deleteMany({ where: { projectId } });
    await tx.jobPhoto.deleteMany({ where: { projectId } });
    await tx.jobNote.deleteMany({ where: { projectId } });
  });
  return photos.map((photo) => photo.fileId);
}

/**
 * What this Block holds for a job, so only an empty job can be deleted (docs/stage-2-projects.md "Deleting a job").
 */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Project") return [];
  // What's in Recently deleted goes with the job when it's removed for good, so only live things count.
  const live = query.includeDeleted ? {} : { deletedAt: null };
  const [photos, notes] = await Promise.all([
    db.jobPhoto.count({ where: { projectId: query.entityId, ...live } }),
    db.jobNote.count({ where: { projectId: query.entityId, ...live } }),
  ]);
  return [
    { count: photos, one: "photo", many: "photos" },
    { count: notes, one: "note", many: "notes" },
  ];
}
