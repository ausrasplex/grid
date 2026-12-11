// A job's checklist (docs/stage-2-projects.md "Job checklist"). Everything
// is the business's own list for the job (ctx.companyId); seeing it needs
// the job, ticking needs checklists.items.tick, changing the list needs
// checklists.items.manage. An archived job's list is kept as it was.

import { badRequest, can, notFound, readLineStandards, requireCompany, type JobLeftover, type JobLeftoversHook, type LineStandard, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { getProject } from "@grid/block-projects";
import { itemsFromText, reportLineText } from "./lines";

const MOD = "checklists";

export interface ChecklistItemJson {
  id: string;
  text: string;
  position: number;
  /** When it was ticked off, or null while it's still to do. */
  doneAt: string | null;
  doneBy: { id: string | null; name: string } | null;
  /** Standards linked to it ("As per AS/NZS 3000:2018 Cl 3.7.2"). */
  standards: LineStandard[];
}

type ItemRecord = { id: string; text: string; position: number; doneAt: Date | null; doneById: string | null; doneByName: string | null; standards: unknown };

const toJson = (item: ItemRecord): ChecklistItemJson => ({
  id: item.id,
  text: item.text,
  position: item.position,
  doneAt: item.doneAt?.toISOString() ?? null,
  doneBy: item.doneAt ? { id: item.doneById, name: item.doneByName ?? "Someone" } : null,
  standards: readLineStandards(item.standards),
});

const itemSelect = { id: true, text: true, position: true, doneAt: true, doneById: true, doneByName: true, standards: true } as const;

/** The job (checks you can see it); for changes, it mustn't be archived. */
async function jobFor(ctx: RequestContext, projectId: string, forChange: boolean) {
  const job = await getProject(ctx, projectId);
  if (forChange && job.archivedAt) throw badRequest("This job is archived: restore it to change its checklist");
  return job;
}

/** One of this business's items, and its job (checked). */
async function itemFor(ctx: RequestContext, itemId: string) {
  const companyId = requireCompany(ctx);
  const item = /^[0-9a-f-]{36}$/.test(itemId) ? await db.checklistItem.findFirst({ where: { id: itemId, companyId }, select: { ...itemSelect, projectId: true } }) : null;
  if (!item) throw notFound("That item isn't on the list any more");
  await jobFor(ctx, item.projectId, true);
  return item;
}

export async function listItems(ctx: RequestContext, projectId: string): Promise<ChecklistItemJson[]> {
  const companyId = requireCompany(ctx);
  await jobFor(ctx, projectId, false);
  const items = await db.checklistItem.findMany({ where: { companyId, projectId }, select: itemSelect, orderBy: { position: "asc" } });
  return items.map(toJson);
}

/** Adds an item, or several (one per line). They go at the end of the list. */
export async function addItems(ctx: RequestContext, projectId: string, text: string): Promise<ChecklistItemJson[]> {
  const companyId = requireCompany(ctx);
  await jobFor(ctx, projectId, true);
  const texts = itemsFromText(text);
  if (!texts.length) throw badRequest("Type something to add");
  return db.$transaction(async (tx) => {
    const last = await tx.checklistItem.findFirst({ where: { companyId, projectId }, orderBy: { position: "desc" }, select: { position: true } });
    let position = (last?.position ?? 0) + 1;
    const added: ChecklistItemJson[] = [];
    for (const itemText of texts) {
      const item = await tx.checklistItem.create({ data: { companyId, projectId, text: itemText, position: position++, createdById: ctx.userId }, select: itemSelect });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ChecklistItem", entityId: item.id, action: "added", diff: { text: itemText, projectId } });
      added.push(toJson(item));
    }
    return added;
  });
}

export async function renameItem(ctx: RequestContext, itemId: string, text: string): Promise<ChecklistItemJson> {
  const companyId = requireCompany(ctx);
  const before = await itemFor(ctx, itemId);
  return db.$transaction(async (tx) => {
    const item = await tx.checklistItem.update({ where: { id: itemId }, data: { text }, select: itemSelect });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ChecklistItem", entityId: itemId, action: "renamed", diff: { before: before.text, after: text, projectId: before.projectId } });
    return toJson(item);
  });
}

/** Links Standards to an item (the whole list, each with its details copied; docs/standards-block.md). */
export async function setItemStandards(ctx: RequestContext, itemId: string, standards: LineStandard[]): Promise<ChecklistItemJson> {
  const companyId = requireCompany(ctx);
  const before = await itemFor(ctx, itemId);
  const list = readLineStandards(standards);
  return db.$transaction(async (tx) => {
    const item = await tx.checklistItem.update({ where: { id: itemId }, data: { standards: list as unknown as object[] }, select: itemSelect });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: before.projectId,
      entityType: "ChecklistItem",
      entityId: itemId,
      action: "standards_set",
      diff: { text: before.text, standards: list.map((standard) => `${standard.code}${standard.version ? `:${standard.version}` : ""} ${standard.clause}`.trim()) },
    });
    return toJson(item);
  });
}

/** Ticks it off (recording who and when), or puts it back to do. */
export async function tickItem(ctx: RequestContext, itemId: string, done: boolean): Promise<ChecklistItemJson> {
  const companyId = requireCompany(ctx);
  const before = await itemFor(ctx, itemId);
  // Already as asked (two people tapped at once): keep the first tick's who and when.
  if (!!before.doneAt === done) return toJson(before);
  const person = done ? await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }) : null;
  return db.$transaction(async (tx) => {
    const item = await tx.checklistItem.update({
      where: { id: itemId },
      data: done ? { doneAt: new Date(), doneById: ctx.userId, doneByName: person?.name ?? null } : { doneAt: null, doneById: null, doneByName: null },
      select: itemSelect,
    });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      entityType: "ChecklistItem",
      entityId: itemId,
      action: done ? "ticked" : "unticked",
      diff: { text: item.text, projectId: before.projectId, ...(done ? {} : { wasDoneBy: before.doneByName, wasDoneAt: before.doneAt }) },
    });
    return toJson(item);
  });
}

export async function removeItem(ctx: RequestContext, itemId: string): Promise<{ removed: true }> {
  const companyId = requireCompany(ctx);
  const before = await itemFor(ctx, itemId);
  await db.$transaction(async (tx) => {
    await tx.checklistItem.delete({ where: { id: itemId } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      entityType: "ChecklistItem",
      entityId: itemId,
      action: "removed",
      diff: { text: before.text, projectId: before.projectId, wasDone: !!before.doneAt },
    });
  });
  return { removed: true };
}

// ─── Finishing a job with things left (core jobLeftovers hook) ──────────

/** Up to three names, then "and N more". */
function namesOf(texts: string[]): string {
  const shown = texts.slice(0, 3).join(" · ");
  return texts.length > 3 ? `${shown} and ${texts.length - 3} more` : shown;
}

/**
 * Finish job's warning: the items not ticked yet. "Mark all done and finish"
 * ticks them (as the person finishing, so the history says who); finishing
 * without leaves them as they are.
 */
export const leftovers: JobLeftoversHook = {
  async list(ctx, projectId): Promise<JobLeftover[]> {
    const open = (await listItems(ctx, projectId)).filter((item) => !item.doneAt);
    if (!open.length) return [];
    const many = open.length !== 1;
    return [
      {
        key: "checklists.items",
        title: `${open.length} checklist item${many ? "s" : ""} not done`,
        detail: namesOf(open.map((item) => item.text)),
        doneNotes: [many ? `ticks the ${open.length} items` : "ticks the item"],
        leaveNotes: [],
      },
    ];
  },
  async tidy(ctx, projectId, how) {
    if (how !== "done" || !can(ctx, "checklists.items.tick")) return;
    for (const item of (await listItems(ctx, projectId)).filter((entry) => !entry.doneAt)) await tickItem(ctx, item.id, true);
  },
};

/**
 * A report was issued (the Reports Block's "reports.issued", docs/reports-block.md
 * "The Checklist"): each item goes on the job's list as "Report: <Title>",
 * remembering which item it came from so a later revision only adds new ones.
 * Reports doesn't need this Block: it only says the report went out.
 */
export async function addFromReport(
  payload: { reportId: string; projectId: string; addToChecklist: boolean; items: { id: string; title: string }[] },
  meta: { companyId: string | null; actorId: string | null },
): Promise<number> {
  const companyId = meta.companyId;
  if (!companyId || !payload.addToChecklist || !payload.items.length) return 0;
  return db.$transaction(async (tx) => {
    const already = await tx.checklistItem.findMany({
      where: { companyId, projectId: payload.projectId, sourceBlockId: "reports", sourceRef: { in: payload.items.map((item) => item.id) } },
      select: { sourceRef: true },
    });
    const done = new Set(already.map((item) => item.sourceRef));
    const fresh = payload.items.filter((item) => !done.has(item.id));
    if (!fresh.length) return 0;
    const last = await tx.checklistItem.findFirst({ where: { companyId, projectId: payload.projectId }, orderBy: { position: "desc" }, select: { position: true } });
    let position = (last?.position ?? 0) + 1;
    const actor = meta.actorId ?? "system";
    for (const reportItem of fresh) {
      const text = reportLineText(reportItem.title);
      const item = await tx.checklistItem.create({
        data: { companyId, projectId: payload.projectId, text, position: position++, createdById: actor, sourceBlockId: "reports", sourceRef: reportItem.id },
        select: { id: true },
      });
      await audit(tx, { blockId: MOD, actorId: meta.actorId, companyId, entityType: "ChecklistItem", entityId: item.id, action: "added", diff: { text, projectId: payload.projectId, from: "report" } });
    }
    return fresh.length;
  });
}
