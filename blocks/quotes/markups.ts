// A quote's markups from outside the quote (docs/materials-block.md §8): its
// job's, its client's, the business's category %s and business %, and the
// business's order. Kept on the quote (Quote.markupContext) so a draft
// doesn't change by itself when a setting changes and a sent quote never
// does. Also the client's and job's own markup settings.
import { badRequest, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Prisma, type Tx } from "@grid/db";
import { businessMarkups } from "@grid/block-materials";
import { chooseMarkup, markupLabel, type MarkupContext, type MarkupSource } from "@grid/block-materials/markups";

const MOD = "quotes";
const percentOrNull = (value: Prisma.Decimal | null | undefined) => (value == null ? null : Number(value));

/** A client's markup: their own, else their business's, with whose it is. */
export async function clientMarkup(tx: Tx, companyId: string, clientId: string | null): Promise<{ percent: number | null; name: string | null }> {
  if (!clientId) return { percent: null, name: null };
  const client = await tx.client.findFirst({
    where: { id: clientId, companyId },
    select: { name: true, materialMarkupPct: true, business: { select: { name: true, materialMarkupPct: true } } },
  });
  if (!client) return { percent: null, name: null };
  if (client.materialMarkupPct != null) return { percent: Number(client.materialMarkupPct), name: client.name };
  if (client.business?.materialMarkupPct != null) return { percent: Number(client.business.materialMarkupPct), name: client.business.name };
  return { percent: null, name: null };
}

/** This business's markup on a job (its own part of the job). */
export async function jobMarkup(tx: Tx, companyId: string, projectId: string | null): Promise<number | null> {
  if (!projectId) return null;
  const part = await tx.projectCompany.findFirst({ where: { projectId, companyId }, select: { materialMarkupPct: true } });
  return percentOrNull(part?.materialMarkupPct);
}

/** The markups a quote for this client and job would be priced with now. */
export async function markupContextFor(tx: Tx, companyId: string, clientId: string | null, projectId: string | null): Promise<MarkupContext> {
  const [business, client, job] = await Promise.all([businessMarkups(companyId), clientMarkup(tx, companyId, clientId), jobMarkup(tx, companyId, projectId)]);
  return {
    order: business.order,
    job,
    client: client.percent,
    clientName: client.name,
    business: business.business,
    categories: business.categories,
    forClientId: clientId,
    forProjectId: projectId,
  };
}

/**
 * Works out a draft's markups when it has none yet, or its client or job
 * changed (a different client's markup belongs to the new one). Otherwise
 * it keeps what it has: changed settings are offered, not forced.
 */
export async function keepMarkupContext(tx: Tx, companyId: string, quoteId: string, options: { refresh?: boolean } = {}): Promise<void> {
  const quote = await tx.quote.findFirst({ where: { id: quoteId, companyId }, select: { status: true, clientId: true, projectId: true, markupContext: true } });
  if (!quote || quote.status !== "DRAFT") return;
  const kept = quote.markupContext as { forClientId?: string | null; forProjectId?: string | null } | null;
  const same = kept && (kept.forClientId ?? null) === quote.clientId && (kept.forProjectId ?? null) === quote.projectId;
  if (same && !options.refresh) return;
  const context = await markupContextFor(tx, companyId, quote.clientId, quote.projectId);
  await tx.quote.update({ where: { id: quoteId }, data: { markupContext: context as unknown as Prisma.InputJsonValue } });
}

/**
 * What material lines need from Materials (Materials part 5): each one's
 * category (category markups) and cost (for people who can't see costs, so
 * the markup still prices it), by material id. A material that isn't this
 * business's, or was removed, is refused.
 */
export async function materialsForLines(tx: Tx, companyId: string, materialIds: (string | null | undefined)[], options: { allowRemoved?: string[] } = {}) {
  const ids = [...new Set(materialIds.filter((id): id is string => !!id))];
  const result = new Map<string, { categoryId: string | null; cost: Prisma.Decimal | null; unit: string }>();
  if (!ids.length) return result;
  const rows = await tx.material.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, categoryId: true, cost: true, unit: true, deletedAt: true } });
  const allowRemoved = new Set(options.allowRemoved ?? []);
  for (const id of ids) {
    const row = rows.find((material) => material.id === id);
    // A line already on the quote keeps working if its material is removed later; a new one can't use it.
    if (!row || (row.deletedAt && !allowRemoved.has(id))) throw badRequest("That material isn't in your Materials any more. Pick it again.");
    result.set(id, { categoryId: row.categoryId, cost: row.cost, unit: row.unit });
  }
  return result;
}

/**
 * Materials as Kits price them (Materials part 5): their cost, and a price
 * before the quote's, job's and client's markups are known: cost plus the
 * business's category or business markup (in its order), else cost. Keyed
 * "material:<id>" beside price list items.
 */
export async function materialPricesByIds(companyId: string, ids: string[]) {
  const unique = [...new Set(ids)].filter(Boolean);
  const result = new Map<string, { id: string; kind: "MATERIAL"; name: string; unit: string; costCents: number | null; sellCents: number; taxCodeId: string | null; removed: boolean }>();
  if (!unique.length) return result;
  const [rows, business] = await Promise.all([
    db.material.findMany({ where: { companyId, id: { in: unique } }, select: { id: true, name: true, finish: true, unit: true, cost: true, categoryId: true, deletedAt: true } }),
    businessMarkups(companyId),
  ]);
  for (const row of rows) {
    const costCents = row.cost == null ? null : Math.round(Number(row.cost) * 100);
    const choice = chooseMarkup({ CATEGORY: row.categoryId ? business.categories[row.categoryId]?.percent : null, BUSINESS: business.business }, business.order);
    const sellCents = costCents == null ? 0 : choice ? Math.round(costCents * (1 + choice.percent / 100)) : costCents;
    result.set(materialKey(row.id), { id: row.id, kind: "MATERIAL", name: row.finish ? `${row.name}, ${row.finish}` : row.name, unit: row.unit, costCents, sellCents, taxCodeId: null, removed: !!row.deletedAt });
  }
  return result;
}

/** How a material sits beside price list items in a Kit's price map. */
export const materialKey = (materialId: string) => `material:${materialId}`;

/** The material's category for each price list item, so a line keeps it (category markups). */
export async function categoriesForItems(tx: Tx, companyId: string, priceItemIds: (string | null | undefined)[]): Promise<Map<string, string>> {
  const ids = [...new Set(priceItemIds.filter((id): id is string => !!id))];
  if (!ids.length) return new Map();
  const items = await tx.priceItem.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, materialId: true } });
  const materialIds = items.flatMap((item) => (item.materialId ? [item.materialId] : []));
  const materials = materialIds.length ? await tx.material.findMany({ where: { id: { in: materialIds }, companyId }, select: { id: true, categoryId: true } }) : [];
  const categoryOf = new Map(materials.map((material) => [material.id, material.categoryId]));
  const result = new Map<string, string>();
  for (const item of items) {
    const categoryId = item.materialId ? categoryOf.get(item.materialId) : null;
    if (categoryId) result.set(item.id, categoryId);
  }
  return result;
}

// ---------------------------------------------------------------------
// The client's and job's own markup settings (quotes.costs.view)
// ---------------------------------------------------------------------

/** Sets a client's standing markup (a person, or a client business for everyone at it). */
export async function setClientMarkup(ctx: RequestContext, kind: "client" | "business", id: string, percent: number | null) {
  const companyId = requireCompany(ctx);
  return db.$transaction(async (tx) => {
    if (kind === "client") {
      const client = await tx.client.findFirst({ where: { id, companyId }, select: { id: true, name: true, materialMarkupPct: true } });
      if (!client) throw notFound("Client not found");
      await tx.client.update({ where: { id }, data: { materialMarkupPct: percent } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Client", entityId: id, action: "markup_set", diff: { name: client.name, from: percentOrNull(client.materialMarkupPct), to: percent } });
    } else {
      const business = await tx.clientBusiness.findFirst({ where: { id, companyId }, select: { id: true, name: true, materialMarkupPct: true } });
      if (!business) throw notFound("Client business not found");
      await tx.clientBusiness.update({ where: { id }, data: { materialMarkupPct: percent } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ClientBusiness", entityId: id, action: "markup_set", diff: { name: business.name, from: percentOrNull(business.materialMarkupPct), to: percent } });
    }
    return { id, percent };
  });
}

/** Sets this business's markup on a job. Only a job this business is on. */
export async function setJobMarkup(ctx: RequestContext, projectId: string, percent: number | null) {
  const companyId = requireCompany(ctx);
  return db.$transaction(async (tx) => {
    const part = await tx.projectCompany.findFirst({ where: { projectId, companyId }, select: { id: true, materialMarkupPct: true, project: { select: { name: true } } } });
    if (!part) throw notFound("Job not found");
    if (percent != null && (percent < 0 || !Number.isFinite(percent))) throw badRequest("A markup can't be below 0%");
    await tx.projectCompany.update({ where: { id: part.id }, data: { materialMarkupPct: percent } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId, entityType: "Project", entityId: projectId, action: "markup_set", diff: { name: part.project.name, from: percentOrNull(part.materialMarkupPct), to: percent } });
    return { projectId, percent };
  });
}

/** What the job markup card shows: the job's own %, and what it would be without it. */
export async function jobMarkupView(ctx: RequestContext, projectId: string) {
  const companyId = requireCompany(ctx);
  const part = await db.projectCompany.findFirst({ where: { projectId, companyId }, select: { materialMarkupPct: true, project: { select: { clientId: true } } } });
  if (!part) return null;
  const [client, business] = await Promise.all([clientMarkup(db, companyId, part.project.clientId), businessMarkups(companyId)]);
  return {
    percent: percentOrNull(part.materialMarkupPct),
    otherwise: client.percent != null ? { percent: client.percent, label: `Uses ${client.name ?? "the client"}'s ${client.percent}%.` } : business.business != null ? { percent: business.business, label: `Uses your business markup, ${business.business}%.` } : null,
  };
}

/** What the client markup card shows: their own %, and what's used without it. */
export async function clientMarkupView(ctx: RequestContext, kind: "client" | "business", id: string) {
  const companyId = requireCompany(ctx);
  const [row, business] = await Promise.all([
    kind === "client"
      ? db.client.findFirst({ where: { id, companyId }, select: { materialMarkupPct: true, business: { select: { name: true, materialMarkupPct: true } } } })
      : db.clientBusiness.findFirst({ where: { id, companyId }, select: { materialMarkupPct: true } }),
    businessMarkups(companyId),
  ]);
  if (!row) return null;
  const theirBusiness = "business" in row && row.business?.materialMarkupPct != null ? { name: row.business.name, percent: Number(row.business.materialMarkupPct) } : null;
  return {
    percent: percentOrNull(row.materialMarkupPct),
    otherwise: theirBusiness ? `Uses ${theirBusiness.name}'s ${theirBusiness.percent}%.` : business.business != null ? `Uses your business markup, ${business.business}%.` : null,
  };
}

/**
 * Prices materials for a job and client the way a new invoice line is
 * priced (Materials part 5 step 3): cost plus the first of the job's,
 * client's, category and business markups in the business's order (an
 * invoice has no line, Kit or quote markup of its own), else cost. Ex tax,
 * per unit. A material that isn't this business's, or was removed, is left
 * out unless it's in keepRemoved (a line already on the invoice).
 */
export async function priceMaterialsFor(
  companyId: string,
  where: { clientId: string | null; projectId: string | null },
  materialIds: string[],
  options: { keepRemoved?: string[] } = {},
) {
  const unique = [...new Set(materialIds)].filter(Boolean);
  const result = new Map<string, { materialId: string; name: string; unit: string; categoryId: string | null; costCents: number | null; exTaxCents: number; markup: { percent: number; from: MarkupSource; label: string } | null }>();
  if (!unique.length) return result;
  const keepRemoved = new Set(options.keepRemoved ?? []);
  const [rows, context] = await Promise.all([
    db.material.findMany({ where: { companyId, id: { in: unique } }, select: { id: true, name: true, finish: true, unit: true, cost: true, categoryId: true, deletedAt: true } }),
    markupContextFor(db, companyId, where.clientId, where.projectId),
  ]);
  for (const row of rows) {
    if (row.deletedAt && !keepRemoved.has(row.id)) continue;
    const costCents = row.cost == null ? null : Math.round(Number(row.cost) * 100);
    const choice =
      costCents == null
        ? null
        : chooseMarkup({ JOB: context.job, CLIENT: context.client, CATEGORY: row.categoryId ? context.categories[row.categoryId]?.percent : null, BUSINESS: context.business }, context.order);
    result.set(row.id, {
      materialId: row.id,
      name: row.finish ? `${row.name}, ${row.finish}` : row.name,
      unit: row.unit,
      categoryId: row.categoryId,
      costCents,
      exTaxCents: costCents == null ? 0 : choice ? Math.round(costCents * (1 + choice.percent / 100)) : costCents,
      markup: choice ? { ...choice, label: markupLabel(choice, { clientName: context.clientName, categoryName: row.categoryId ? context.categories[row.categoryId]?.name : null }) } : null,
    });
  }
  return result;
}
