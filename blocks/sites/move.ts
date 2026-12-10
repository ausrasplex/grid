// Moving a job to another floor (docs/stage-2-projects.md "Moving a job to
// another floor"): where people last were on the site follows the job, so
// "back to where you were" doesn't land on the old floor. Nothing to count.

import type { JobAreaMoveHook, JobAreaMoveInput } from "@grid/core";
import type { Tx } from "@grid/db";

async function move(tx: unknown, input: JobAreaMoveInput) {
  await (tx as Tx).userSiteLocation.updateMany({
    where: { projectId: input.projectId, buildingId: input.from.buildingId, levelId: input.from.levelId },
    data: { buildingId: input.to.buildingId, levelId: input.to.levelId },
  });
  return [];
}

export const jobAreaMove: JobAreaMoveHook = { places: async () => [], count: async () => [], move };
