// Moving a job to another floor (docs/stage-2-projects.md "Moving a job to
// another floor"): gear still on the job at that floor goes with it. Past
// moves and fault reports keep the place they had then, so the history stays
// true.

import type { JobAreaMoveHook, JobAreaMoveInput, JobPlace, LevelUsage } from "@grid/core";
import { db, type Tx } from "@grid/db";

const atPlace = (place: JobPlace) => ({ buildingId: place.buildingId, levelId: place.levelId });
/** Gear on the job right now: the custody row with no end. */
const current = { toAt: null, asset: { deletedAt: null } };

async function places(projectId: string): Promise<JobPlace[]> {
  const rows = await db.assetCustody.findMany({
    where: { projectId, buildingId: { not: null }, ...current },
    distinct: ["buildingId", "levelId"],
    select: { buildingId: true, levelId: true },
  });
  return rows.map((row) => ({ buildingId: row.buildingId!, levelId: row.levelId }));
}

async function count(projectId: string, place: JobPlace): Promise<LevelUsage[]> {
  const gear = await db.assetCustody.count({ where: { projectId, ...atPlace(place), ...current } });
  return [{ count: gear, one: "asset left there", many: "assets left there" }];
}

async function move(tx: unknown, input: JobAreaMoveInput): Promise<LevelUsage[]> {
  const moved = await (tx as Tx).assetCustody.updateMany({
    where: { projectId: input.projectId, ...atPlace(input.from), toAt: null },
    // The current stay reads as the new floor ("ED Refurbish · Tower B Level 5"); earlier stays keep theirs.
    data: { ...atPlace(input.to), placeName: [input.names.job, input.names.to].filter(Boolean).join(" · ") },
  });
  return [{ count: moved.count, one: "asset", many: "assets" }];
}

export const jobAreaMove: JobAreaMoveHook = { places, count, move };
