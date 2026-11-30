// The Service section on a worker's own tool (docs/worker-assets-block.md),
// switched on per tool like Docket's. Routines ("Test & tag every 3
// months, must pass") and the log of tests and services done. These are the
// worker's own reminders: Due and Overdue chips, no business is told and
// nothing is blocked.

import "server-only";
import { badRequest, notFound, type RequestContext } from "@grid/core";
import { audit, db, type Tx } from "@grid/db";
import { nextServiceDue, routineDue, today, type CheckLike, type Due } from "./dates";
import { BLOCK_ID, ownAsset } from "./service";
import type { CheckInput, RoutineInput } from "./validation";

const dayOf = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

export interface RoutineView {
  id: string;
  name: string;
  everyMonths: number | null;
  mustPass: boolean;
  notes: string | null;
  lastDone: string | null;
  due: Due;
}

export interface CheckView {
  id: string;
  date: string;
  title: string;
  result: "PASS" | "FAIL";
  doneBy: string | null;
  tagColour: string | null;
  notes: string | null;
  routineIds: string[];
}

export async function serviceFor(ctx: RequestContext, assetId: string): Promise<{ routines: RoutineView[]; checks: CheckView[] }> {
  await ownAsset(db, ctx, assetId);
  const [routines, checks] = await Promise.all([
    db.workerAssetRoutine.findMany({ where: { assetId, deletedAt: null }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] }),
    db.workerAssetCheck.findMany({ where: { assetId, deletedAt: null }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }),
  ]);
  const checkList: CheckLike[] = checks.map((check) => ({ date: dayOf(check.date)!, routineIds: check.routineIds, result: check.result }));
  const todayIs = today();
  return {
    routines: routines.map((routine) => {
      const passing = checkList.filter((check) => check.routineIds.includes(routine.id) && (!routine.mustPass || check.result === "PASS"));
      return {
        id: routine.id,
        name: routine.name,
        everyMonths: routine.everyMonths,
        mustPass: routine.mustPass,
        notes: routine.notes,
        lastDone: passing.reduce<string | null>((latest, check) => (!latest || check.date > latest ? check.date : latest), null),
        due: routineDue(routine, checkList, todayIs),
      };
    }),
    checks: checks.map((check) => ({ id: check.id, date: dayOf(check.date)!, title: check.title, result: check.result, doneBy: check.doneBy, tagColour: check.tagColour, notes: check.notes, routineIds: check.routineIds })),
  };
}

/** Keeps the tool's soonest must-pass due date up to date, for the list's chips and Home. */
export async function refreshDue(tx: Tx, assetId: string) {
  const [routines, checks] = await Promise.all([
    tx.workerAssetRoutine.findMany({ where: { assetId, deletedAt: null } }),
    tx.workerAssetCheck.findMany({ where: { assetId, deletedAt: null }, select: { date: true, routineIds: true, result: true } }),
  ]);
  const dueOn = nextServiceDue(routines, checks.map((check) => ({ date: dayOf(check.date)!, routineIds: check.routineIds, result: check.result })));
  await tx.workerAsset.update({ where: { id: assetId }, data: { nextServiceDue: dueOn ? asDate(dueOn) : null } });
}

export async function saveRoutine(ctx: RequestContext, assetId: string, id: string | null, input: RoutineInput) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const data = { name: input.name, everyMonths: input.everyMonths ?? null, mustPass: input.mustPass, notes: input.notes };
    let routineId = id;
    if (id) {
      const before = await tx.workerAssetRoutine.findFirst({ where: { id, assetId, deletedAt: null } });
      if (!before) throw notFound("That routine isn't there any more");
      await tx.workerAssetRoutine.update({ where: { id }, data });
    } else {
      const last = await tx.workerAssetRoutine.aggregate({ where: { assetId }, _max: { sort: true } });
      routineId = (await tx.workerAssetRoutine.create({ data: { ...data, assetId, sort: (last._max.sort ?? 0) + 1 } })).id;
      // Adding a routine switches the section on.
      if (!asset.serviceEnabled) await tx.workerAsset.update({ where: { id: assetId }, data: { serviceEnabled: true } });
    }
    await refreshDue(tx, assetId);
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetRoutine", entityId: routineId!, action: id ? "updated" : "added", diff: { tool: asset.number, name: input.name, everyMonths: input.everyMonths ?? null } });
  });
  return serviceFor(ctx, assetId);
}

export async function removeRoutine(ctx: RequestContext, assetId: string, id: string) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const before = await tx.workerAssetRoutine.findFirst({ where: { id, assetId, deletedAt: null } });
    if (!before) throw notFound("That routine isn't there any more");
    await tx.workerAssetRoutine.update({ where: { id }, data: { deletedAt: new Date() } });
    await refreshDue(tx, assetId);
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetRoutine", entityId: id, action: "removed", diff: { tool: asset.number, name: before.name } });
  });
  return serviceFor(ctx, assetId);
}

/** Logs a test or service. Only this tool's routines can be ticked. */
export async function saveCheck(ctx: RequestContext, assetId: string, id: string | null, input: CheckInput) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const ownRoutines = await tx.workerAssetRoutine.count({ where: { assetId, deletedAt: null, id: { in: input.routineIds } } });
    if (ownRoutines !== new Set(input.routineIds).size) throw badRequest("One of those routines isn't on this tool");
    const data = { date: asDate(input.date), routineIds: input.routineIds, title: input.title, result: input.result, doneBy: input.doneBy, tagColour: input.tagColour, notes: input.notes };
    let checkId = id;
    if (id) {
      const before = await tx.workerAssetCheck.findFirst({ where: { id, assetId, deletedAt: null } });
      if (!before) throw notFound("That entry isn't there any more");
      await tx.workerAssetCheck.update({ where: { id }, data });
    } else checkId = (await tx.workerAssetCheck.create({ data: { ...data, assetId } })).id;
    await refreshDue(tx, assetId);
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetCheck", entityId: checkId!, action: id ? "updated" : "logged", diff: { tool: asset.number, title: input.title, date: input.date, result: input.result } });
  });
  return serviceFor(ctx, assetId);
}

export async function deleteCheck(ctx: RequestContext, assetId: string, id: string) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const before = await tx.workerAssetCheck.findFirst({ where: { id, assetId, deletedAt: null } });
    if (!before) throw notFound("That entry isn't there any more");
    await tx.workerAssetCheck.update({ where: { id }, data: { deletedAt: new Date() } });
    await refreshDue(tx, assetId);
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetCheck", entityId: id, action: "deleted", diff: { tool: asset.number, title: before.title, date: dayOf(before.date) } });
  });
  return serviceFor(ctx, assetId);
}

/** For Home's Needs attention: your tools with Service on whose test is overdue or due within 30 days. */
export async function serviceAttention(ctx: RequestContext) {
  const horizon = new Date(`${today()}T00:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + 30);
  return db.workerAsset.findMany({
    where: { ownerUserId: ctx.userId, deletedAt: null, archivedAt: null, serviceEnabled: true, nextServiceDue: { lte: horizon } },
    orderBy: { nextServiceDue: "asc" },
    select: { id: true, number: true, name: true, nextServiceDue: true },
  });
}
