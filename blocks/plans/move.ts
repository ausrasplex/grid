// Moving a job to another floor (docs/stage-2-projects.md "Moving a job to
// another floor"): the drawing sheets that were ticked go to the new floor.
// Markups, icons, checklists and layers live on the sheet, so they go with it.
// Sheets left unticked stay on their floor (a Level 3 drawing is still a
// Level 3 drawing).

import type { JobAreaMoveHook, JobAreaMoveInput, JobPlace, JobPlaceSheet, LevelUsage } from "@grid/core";
import { db, type Tx } from "@grid/db";

const atPlace = (place: JobPlace) => ({ buildingId: place.buildingId, levelId: place.levelId });
const sheetName = (sheet: { number: string; title: string }) => [sheet.number, sheet.title].filter(Boolean).join(" ");

async function places(projectId: string): Promise<JobPlace[]> {
  const sheets = await db.planSheet.findMany({
    where: { projectId, buildingId: { not: null }, purgedAt: null },
    distinct: ["buildingId", "levelId"],
    select: { buildingId: true, levelId: true },
  });
  return sheets.map((sheet) => ({ buildingId: sheet.buildingId!, levelId: sheet.levelId }));
}

async function count(projectId: string, place: JobPlace): Promise<LevelUsage[]> {
  const sheets = await db.planSheet.count({ where: { projectId, ...atPlace(place), deletedAt: null, purgedAt: null } });
  return [{ count: sheets, one: "plan sheet", many: "plan sheets" }];
}

/** Sheets at the place, in sheet-number order, for the tick list. */
async function sheets(projectId: string, place: JobPlace): Promise<JobPlaceSheet[]> {
  const rows = await db.planSheet.findMany({
    where: { projectId, ...atPlace(place), deletedAt: null, purgedAt: null },
    select: { id: true, number: true, title: true },
    orderBy: { number: "asc" },
  });
  return rows.map((sheet) => ({ id: sheet.id, name: sheetName(sheet) }));
}

async function move(tx: unknown, input: JobAreaMoveInput): Promise<LevelUsage[]> {
  if (!input.sheetIds.length) return [];
  // Only sheets on this job and at this place, whatever ids were sent. Deleted ones too, if ticked: they come back on the new floor.
  const moved = await (tx as Tx).planSheet.updateMany({
    where: { id: { in: input.sheetIds }, projectId: input.projectId, ...atPlace(input.from), purgedAt: null },
    data: atPlace(input.to),
  });
  return [{ count: moved.count, one: "plan sheet", many: "plan sheets" }];
}

export const jobAreaMove: JobAreaMoveHook = { places, count, sheets, move };
