// Archiving and deleting buildings and levels (docs/stage-2-projects.md
// "Archiving and deleting buildings and levels", docs/recently-deleted.md).
//
//   Archive   a building or level that's gone or no longer looked after.
//             Kept for old jobs (their pages, photos and reports still name
//             it); left out of new jobs, Covers and the pickers. Refused
//             while an active job covers it (for a level, one on its whole
//             building too). Restore brings it back.
//   Delete    only one never used: no job has ever covered it (any business,
//             finished and Recently deleted jobs too) and nothing is filed
//             to it (plans, photos, notes, quotes, report items, gear).
//             Every Block answers through its `placeUsage` hook. It goes to
//             Recently deleted.
//   Put back  an Admin, from Settings › Recently deleted.
//   For good  the nightly clean-up, once Recently deleted runs out (purgeDeleted in ./deleting).
//
// Both are `sites.structure.remove` (Owners and Admins), by the business that looks after the site.

import "server-only";
import { conflict, notFound, requireCompany, requirePutBack, usageWords, whatIsFiledTo, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { levelKey } from "./address";
import { ownedBuilding, ownedLevel } from "./service";

const MOD = "sites";

export type PlaceKind = "building" | "level";

/** The building or level, owned by this business, with what's needed to say its name. */
async function ownedPlace(ctx: RequestContext, kind: PlaceKind, id: string) {
  if (kind === "building") {
    const { building, companyId } = await ownedBuilding(db, ctx, id);
    return { companyId, name: building.name, buildingId: building.id, levelId: null, archivedAt: building.archivedAt, buildingName: building.name };
  }
  const { level, building, companyId } = await ownedLevel(db, ctx, id);
  return { companyId, name: level.name, buildingId: building.id, levelId: level.id, archivedAt: level.archivedAt, buildingName: building.name };
}

export interface PlaceCheck {
  name: string;
  archived: boolean;
  /** "2 jobs have covered it, 12 photos": empty when it was never used and can be deleted. */
  used: string;
  /** Active jobs covering it: archive is refused while there are any. */
  activeJobs: number;
}

/** Before Archive or Delete: what's on it, so the sheet can say which one is open. */
export async function checkPlace(ctx: RequestContext, kind: PlaceKind, id: string): Promise<PlaceCheck> {
  const place = await ownedPlace(ctx, kind, id);
  const [filed, active] = await Promise.all([
    whatIsFiledTo({ buildingId: place.buildingId, levelId: place.levelId }),
    whatIsFiledTo({ buildingId: place.buildingId, levelId: place.levelId, activeJobsOnly: true }),
  ]);
  return { name: place.name, archived: !!place.archivedAt, used: usageWords(filed), activeJobs: active.reduce((total, line) => total + line.count, 0) };
}

export async function archivePlace(ctx: RequestContext, kind: PlaceKind, id: string) {
  const place = await ownedPlace(ctx, kind, id);
  if (place.archivedAt) return { id, archived: true };
  const active = await whatIsFiledTo({ buildingId: place.buildingId, levelId: place.levelId, activeJobsOnly: true });
  if (active.length) {
    const one = active.reduce((total, line) => total + line.count, 0) === 1;
    throw conflict(`${place.name} can't be archived: ${usageWords(active)}. Finish ${one ? "that job" : "those jobs"} or take ${place.name} off ${one ? "it" : "them"} first.`);
  }
  await db.$transaction(async (tx) => {
    const data = { archivedAt: new Date(), archivedById: ctx.userId };
    if (kind === "building") await tx.building.update({ where: { id }, data });
    else await tx.level.update({ where: { id }, data });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: place.companyId, entityType: kind === "building" ? "Building" : "Level", entityId: id, action: "archived", diff: { name: place.name, ...(kind === "level" ? { building: place.buildingName } : {}) } });
  });
  return { id, archived: true };
}

export async function restorePlace(ctx: RequestContext, kind: PlaceKind, id: string) {
  const place = await ownedPlace(ctx, kind, id);
  if (!place.archivedAt) return { id, archived: false };
  await db.$transaction(async (tx) => {
    const data = { archivedAt: null, archivedById: null };
    if (kind === "building") await tx.building.update({ where: { id }, data });
    else await tx.level.update({ where: { id }, data });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: place.companyId, entityType: kind === "building" ? "Building" : "Level", entityId: id, action: "restored", diff: { name: place.name, ...(kind === "level" ? { building: place.buildingName } : {}) } });
  });
  return { id, archived: false };
}

export async function deletePlace(ctx: RequestContext, kind: PlaceKind, id: string) {
  const place = await ownedPlace(ctx, kind, id);
  const filed = await whatIsFiledTo({ buildingId: place.buildingId, levelId: place.levelId });
  if (filed.length) throw conflict(`${place.name} can't be deleted: ${usageWords(filed)}. Archive it instead to keep that history.`);
  await db.$transaction(async (tx) => {
    const data = { deletedAt: new Date(), deletedById: ctx.userId };
    if (kind === "building") {
      await tx.building.update({ where: { id }, data });
      await tx.userSiteLocation.updateMany({ where: { buildingId: id }, data: { buildingId: null, levelId: null } });
    } else {
      await tx.level.update({ where: { id }, data });
      await tx.userSiteLocation.updateMany({ where: { levelId: id }, data: { levelId: null } });
    }
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: place.companyId, entityType: kind === "building" ? "Building" : "Level", entityId: id, action: "deleted", diff: { name: place.name, ...(kind === "level" ? { building: place.buildingName } : {}) } });
  });
  return { id, deleted: true };
}

/** Settings › Recently deleted › Put back (Admins). */
export async function putBackPlace(ctx: RequestContext, kind: PlaceKind, id: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    if (kind === "building") {
      const building = await tx.building.findFirst({ where: { id, deletedAt: { not: null }, site: { ownerCompanyId: companyId, deletedAt: null } }, select: { name: true } });
      if (!building) throw notFound("That building isn't in Recently deleted any more");
      await tx.building.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Building", entityId: id, action: "restored_from_deleted", diff: { name: building.name } });
      return;
    }
    const level = await tx.level.findFirst({
      where: { id, deletedAt: { not: null }, building: { deletedAt: null, site: { ownerCompanyId: companyId, deletedAt: null } } },
      select: { name: true, shortName: true, buildingId: true, building: { select: { name: true } } },
    });
    if (!level) throw notFound("That level isn't in Recently deleted any more, or its building was deleted");
    // Every level in a building needs its own name and short name.
    const others = await tx.level.findMany({ where: { buildingId: level.buildingId, deletedAt: null }, select: { name: true, shortName: true } });
    const sameName = others.find((other) => levelKey(other.name) === levelKey(level.name) || other.shortName.toLowerCase() === level.shortName.toLowerCase());
    if (sameName) throw conflict(`${level.building.name} has a level called "${sameName.name}" (${sameName.shortName}) since. Rename it first, then put this one back.`);
    await tx.level.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Level", entityId: id, action: "restored_from_deleted", diff: { name: level.name, building: level.building.name } });
  });
  return { id, deletedAt: null };
}
