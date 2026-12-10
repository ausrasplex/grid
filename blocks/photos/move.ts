// Moving a job to another floor (docs/stage-2-projects.md "Moving a job to
// another floor"): photos and notes at one place on the job go to another.
// A photo pinned to a plan sheet goes where its sheet goes: pinned to a sheet
// that moves, it moves; pinned to one left behind, it stays with it.

import type { JobAreaMoveHook, JobAreaMoveInput, JobPlace, LevelUsage } from "@grid/core";
import { db, type Prisma, type Tx } from "@grid/db";

const atPlace = (place: JobPlace) => ({ buildingId: place.buildingId, levelId: place.levelId });

/** Every place the job has photos or notes (Recently deleted too, so they come back to the right floor). */
async function places(projectId: string): Promise<JobPlace[]> {
  const where = { projectId, buildingId: { not: null }, purgedAt: null };
  const [photoPlaces, notePlaces] = await Promise.all([
    db.jobPhoto.findMany({ where, distinct: ["buildingId", "levelId"], select: { buildingId: true, levelId: true } }),
    db.jobNote.findMany({ where, distinct: ["buildingId", "levelId"], select: { buildingId: true, levelId: true } }),
  ]);
  return [...photoPlaces, ...notePlaces].map((place) => ({ buildingId: place.buildingId!, levelId: place.levelId }));
}

async function count(projectId: string, place: JobPlace): Promise<LevelUsage[]> {
  const live = { projectId, ...atPlace(place), deletedAt: null, purgedAt: null };
  const [photos, pinned, notes] = await Promise.all([
    db.jobPhoto.count({ where: { ...live, planSheetId: null } }),
    db.jobPhoto.count({ where: { ...live, planSheetId: { not: null } } }),
    db.jobNote.count({ where: live }),
  ]);
  return [
    { count: photos, one: "photo", many: "photos" },
    { count: pinned, one: "photo pinned to a plan (it goes with its sheet)", many: "photos pinned to plans (they go with their sheets)" },
    { count: notes, one: "note", many: "notes" },
  ];
}

async function move(tx: unknown, input: JobAreaMoveInput): Promise<LevelUsage[]> {
  const database = tx as Tx;
  const to = atPlace(input.to);
  // Loose photos at the place, and every photo pinned to a sheet that's moving (wherever it was filed).
  const photoWhere: Prisma.JobPhotoWhereInput = {
    projectId: input.projectId,
    purgedAt: null,
    OR: [{ ...atPlace(input.from), planSheetId: null }, ...(input.sheetIds.length ? [{ planSheetId: { in: input.sheetIds } }] : [])],
  };
  const photos = await database.jobPhoto.updateMany({ where: photoWhere, data: to });
  const notes = await database.jobNote.updateMany({ where: { projectId: input.projectId, ...atPlace(input.from), purgedAt: null }, data: to });
  return [
    { count: photos.count, one: "photo", many: "photos" },
    { count: notes.count, one: "note", many: "notes" },
  ];
}

export const jobAreaMove: JobAreaMoveHook = { places, count, move };
