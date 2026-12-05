// The business's materials markups (docs/materials-block.md §8): its one
// business %, a % per category and the order Grid tries the places a markup
// can come from. Settings › Materials › Markups, Owners and Admins
// (materials.markups.manage). Materials never hold a markup themselves.
import { badRequest, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Prisma } from "@grid/db";
import { MARKUP_SOURCE_WORDS, categoryMarkup, cleanMarkupOrder, isDefaultMarkupOrder, type MarkupSource } from "./markups";
import type { MarkupSettingsInput } from "./validation";

const MOD = "materials";
const percentOrNull = (value: Prisma.Decimal | null | undefined) => (value == null ? null : Number(value));

export interface MarkupSettingsView {
  businessPct: number | null;
  order: MarkupSource[];
  isDefaultOrder: boolean;
  /** Top categories then their subcategories, each with its own % (if any). */
  categories: { id: string; name: string; parentId: string | null; markupPct: number | null }[];
}

/** The business's markups as the settings page shows them. */
export async function getMarkupSettings(ctx: RequestContext): Promise<MarkupSettingsView> {
  const companyId = requireCompany(ctx);
  const [settings, categories] = await Promise.all([
    db.materialMarkupSettings.findUnique({ where: { companyId } }),
    db.materialCategory.findMany({ where: { companyId, deletedAt: null }, orderBy: [{ sort: "asc" }, { name: "asc" }], select: { id: true, name: true, parentId: true, markupPct: true } }),
  ]);
  const order = cleanMarkupOrder(settings?.markupOrder);
  const tops = categories.filter((category) => !category.parentId);
  const sorted = tops.flatMap((top) => [top, ...categories.filter((category) => category.parentId === top.id)]);
  return {
    businessPct: percentOrNull(settings?.businessPct),
    order,
    isDefaultOrder: isDefaultMarkupOrder(order),
    categories: sorted.map((category) => ({ id: category.id, name: category.name, parentId: category.parentId, markupPct: percentOrNull(category.markupPct) })),
  };
}

/** Saves the business %, the order and the category %s together. One activity entry for what changed. */
export async function saveMarkupSettings(ctx: RequestContext, input: MarkupSettingsInput): Promise<MarkupSettingsView> {
  const companyId = requireCompany(ctx);
  const order = cleanMarkupOrder(input.order);
  await db.$transaction(async (tx) => {
    const before = await tx.materialMarkupSettings.findUnique({ where: { companyId } });
    const categories = await tx.materialCategory.findMany({ where: { companyId, deletedAt: null }, select: { id: true, name: true, markupPct: true } });
    const known = new Map(categories.map((category) => [category.id, category]));
    for (const change of input.categories) if (!known.has(change.id)) throw badRequest("That category isn't one of yours");

    const changes: Record<string, unknown> = {};
    const beforeBusiness = percentOrNull(before?.businessPct);
    if (beforeBusiness !== input.businessPct) changes.businessMarkup = { from: beforeBusiness, to: input.businessPct };
    const beforeOrder = cleanMarkupOrder(before?.markupOrder);
    if (beforeOrder.join() !== order.join()) changes.order = { from: beforeOrder.map((source) => MARKUP_SOURCE_WORDS[source].name), to: order.map((source) => MARKUP_SOURCE_WORDS[source].name) };

    await tx.materialMarkupSettings.upsert({
      where: { companyId },
      create: { companyId, businessPct: input.businessPct, markupOrder: isDefaultMarkupOrder(order) ? [] : order },
      update: { businessPct: input.businessPct, markupOrder: isDefaultMarkupOrder(order) ? [] : order },
    });
    const categoryChanges: Record<string, { from: number | null; to: number | null }> = {};
    for (const change of input.categories) {
      const category = known.get(change.id)!;
      const from = percentOrNull(category.markupPct);
      if (from === change.markupPct) continue;
      await tx.materialCategory.update({ where: { id: change.id }, data: { markupPct: change.markupPct } });
      categoryChanges[category.name] = { from, to: change.markupPct };
    }
    if (Object.keys(categoryChanges).length) changes.categories = categoryChanges;
    if (Object.keys(changes).length) {
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialMarkups", entityId: companyId, action: "updated", diff: changes as Prisma.InputJsonValue });
    }
  });
  return getMarkupSettings(ctx);
}

/**
 * The business's own part of a quote's markups: its order, business % and
 * every category's % with the parent filled in. Quotes adds the job's and
 * client's to make the MarkupContext it keeps.
 */
export async function businessMarkups(companyId: string): Promise<{ order: MarkupSource[]; business: number | null; categories: Record<string, { percent: number; name: string }> }> {
  const [settings, categories] = await Promise.all([
    db.materialMarkupSettings.findUnique({ where: { companyId } }),
    db.materialCategory.findMany({ where: { companyId, deletedAt: null }, select: { id: true, name: true, parentId: true, markupPct: true } }),
  ]);
  const plain = categories.map((category) => ({ id: category.id, parentId: category.parentId, markupPct: percentOrNull(category.markupPct) }));
  const resolved: Record<string, { percent: number; name: string }> = {};
  for (const category of categories) {
    const percent = categoryMarkup(category.id, plain);
    if (percent == null) continue;
    // A subcategory using its parent's % is named after the parent ("Cable 15%"), so it's clear where it came from.
    const named = category.markupPct == null && category.parentId ? categories.find((entry) => entry.id === category.parentId) : category;
    resolved[category.id] = { percent, name: named?.name ?? category.name };
  }
  return { order: cleanMarkupOrder(settings?.markupOrder), business: percentOrNull(settings?.businessPct), categories: resolved };
}
