// Saved filters (Dec 2026): a person's named filters on the Jobs, Sites and
// Quotes lists, shown as chips to put them back on with one tap. Each person's own,
// in each business; nobody else sees them. Written to the audit log like any
// other change. docs/stage-2-projects.md "The Jobs table".

import { badRequest, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { z } from "zod";

const MOD = "companies";

/** The lists that have saved filters. */
export const SAVED_FILTER_LISTS = ["jobs", "sites", "quotes"] as const;
export type SavedFilterList = (typeof SAVED_FILTER_LISTS)[number];

export const savedFilterListSchema = z.enum(SAVED_FILTER_LISTS);

export const savedFilterSchema = z
  .object({
    list: savedFilterListSchema,
    name: z.string().trim().min(1, "Give it a name").max(60),
    /** The filters as the web address has them: "tab=finished&money=overdue". */
    query: z.string().max(4000),
  })
  .strict();

export const savedFilterOrderSchema = z.object({ list: savedFilterListSchema, ids: z.array(z.string().uuid()).max(500) }).strict();

export interface SavedFilterRow {
  id: string;
  name: string;
  query: string;
}

const rowSelect = { id: true, name: true, query: true } as const;

/** This person's saved filters on one list, in their order. */
export async function listSavedFilters(ctx: RequestContext, list: SavedFilterList): Promise<SavedFilterRow[]> {
  const companyId = requireCompany(ctx);
  return db.savedFilter.findMany({ where: { companyId, userId: ctx.userId, list }, select: rowSelect, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
}

/** Save the filters on now under a name. The same name again replaces the old one. */
export async function saveFilter(ctx: RequestContext, input: z.infer<typeof savedFilterSchema>): Promise<SavedFilterRow[]> {
  const companyId = requireCompany(ctx);
  const query = input.query.replace(/^\?/, "");
  if (!query) throw badRequest("Pick some filters to save first");
  await db.$transaction(async (tx) => {
    const sameName = await tx.savedFilter.findFirst({ where: { companyId, userId: ctx.userId, list: input.list, name: { equals: input.name, mode: "insensitive" } } });
    if (sameName) {
      await tx.savedFilter.update({ where: { id: sameName.id }, data: { name: input.name, query } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "SavedFilter", entityId: sameName.id, action: "updated", diff: { list: input.list, name: input.name, query } });
      return;
    }
    const last = await tx.savedFilter.aggregate({ where: { companyId, userId: ctx.userId, list: input.list }, _max: { position: true } });
    const saved = await tx.savedFilter.create({ data: { companyId, userId: ctx.userId, list: input.list, name: input.name, query, position: (last._max.position ?? -1) + 1 } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "SavedFilter", entityId: saved.id, action: "created", diff: { list: input.list, name: input.name, query } });
  });
  return listSavedFilters(ctx, input.list);
}

/** Delete one of your own saved filters. */
export async function deleteSavedFilter(ctx: RequestContext, id: string): Promise<SavedFilterRow[]> {
  const companyId = requireCompany(ctx);
  const saved = await db.savedFilter.findFirst({ where: { id, companyId, userId: ctx.userId } });
  if (!saved) throw notFound("That saved filter has gone");
  await db.$transaction(async (tx) => {
    await tx.savedFilter.delete({ where: { id: saved.id } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "SavedFilter", entityId: saved.id, action: "deleted", diff: { list: saved.list, name: saved.name } });
  });
  return listSavedFilters(ctx, saved.list as SavedFilterList);
}
