// Categories, suppliers and what materials cost (docs/materials-block.md §6).
// Materials keep costs only: markups belong to the quote, Kit, line or job.

import { badRequest, capitalWords, conflict, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Tx } from "@grid/db";
import { canSeeCosts, emitCostsChanged, materialWhere } from "./service";
import type { BulkInput, CategoryInput, SupplierInput } from "./validation";

const MOD = "materials";
const insensitive = (value: string) => ({ equals: value, mode: "insensitive" as const });

// ---------------------------------------------------------------------------
// Categories: two deep at most ("Cable", then "Cable › TPS").
// ---------------------------------------------------------------------------

export interface CategoryRow {
  id: string;
  name: string;
  parentId: string | null;
  /** "Cable › TPS". */
  path: string;
  /** Materials in it (its subcategories' too, for a top category). */
  materials: number;
}

/** The business's categories, each top one followed by its subcategories, A–Z. */
export async function listCategories(ctx: RequestContext): Promise<CategoryRow[]> {
  const companyId = requireCompany(ctx);
  const rows = await db.materialCategory.findMany({
    where: { companyId, deletedAt: null },
    include: { _count: { select: { materials: { where: { deletedAt: null } } } } },
    orderBy: [{ sort: "asc" }, { name: "asc" }],
  });
  const tops = rows.filter((row) => !row.parentId || !rows.some((other) => other.id === row.parentId));
  const result: CategoryRow[] = [];
  for (const top of tops) {
    const children = rows.filter((row) => row.parentId === top.id);
    result.push({ id: top.id, name: top.name, parentId: null, path: top.name, materials: top._count.materials + children.reduce((sum, child) => sum + child._count.materials, 0) });
    for (const child of children) result.push({ id: child.id, name: child.name, parentId: top.id, path: `${top.name} › ${child.name}`, materials: child._count.materials });
  }
  return result;
}

export async function saveCategory(ctx: RequestContext, id: string | null, input: CategoryInput): Promise<CategoryRow> {
  const companyId = requireCompany(ctx);
  return db.$transaction((tx) => saveCategoryIn(tx, ctx, companyId, input, id));
}

/** Adds (or changes) a category inside the caller's transaction. */
async function saveCategoryIn(tx: Tx, ctx: RequestContext, companyId: string, input: CategoryInput, id: string | null = null): Promise<CategoryRow> {
  let parentName: string | null = null;
  if (input.parentId) {
    const parent = await tx.materialCategory.findFirst({ where: { id: input.parentId, companyId, deletedAt: null } });
    if (!parent) throw notFound("Category not found");
    if (parent.parentId) throw conflict("A subcategory can't have its own subcategories.");
    if (parent.id === id) throw conflict("A category can't sit under itself.");
    if (id && (await tx.materialCategory.count({ where: { parentId: id, deletedAt: null } }))) throw conflict("This category has subcategories, so it can't go under another.");
    parentName = parent.name;
  }
  const same = await tx.materialCategory.findFirst({ where: { companyId, deletedAt: null, parentId: input.parentId, name: insensitive(input.name), ...(id ? { id: { not: id } } : {}) } });
  // A new one by a name already there (from a bulk change): use that one.
  if (same && !id) return { id: same.id, name: same.name, parentId: same.parentId, path: [parentName, same.name].filter(Boolean).join(" › "), materials: 0 };
  if (same) throw conflict(`There's already a category called ${same.name} there.`);
  let row;
  if (id) {
    const result = await tx.materialCategory.updateMany({ where: { id, companyId, deletedAt: null }, data: input });
    if (!result.count) throw notFound("Category not found");
    row = await tx.materialCategory.findUniqueOrThrow({ where: { id } });
  } else {
    row = await tx.materialCategory.create({ data: { companyId, ...input } });
  }
  await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialCategory", entityId: row.id, action: id ? "updated" : "created", diff: { name: input.name, under: parentName } });
  return { id: row.id, name: row.name, parentId: row.parentId, path: [parentName, row.name].filter(Boolean).join(" › "), materials: 0 };
}

/** Removes a category and its subcategories. Their materials stay, without a category. */
export async function deleteCategory(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const category = await tx.materialCategory.findFirst({ where: { id, companyId, deletedAt: null } });
    if (!category) throw notFound("Category not found");
    const children = await tx.materialCategory.findMany({ where: { parentId: id, companyId, deletedAt: null }, select: { id: true } });
    const ids = [id, ...children.map((child) => child.id)];
    await tx.materialCategory.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
    const materials = await tx.material.updateMany({ where: { companyId, categoryId: { in: ids } }, data: { categoryId: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialCategory", entityId: id, action: "deleted", diff: { name: category.name, subcategories: children.length, materials: materials.count } });
  });
  return { id, deleted: true };
}

/**
 * The category for a path from a supplier's file ("Cable", "TPS"), made when
 * there isn't one. `made` remembers what this import already found or made.
 */
export async function categoryForPath(tx: Tx, companyId: string, top: string, sub: string | null, made: Map<string, string>): Promise<string> {
  const topKey = top.toLowerCase();
  let topId = made.get(topKey);
  if (!topId) {
    const found = await tx.materialCategory.findFirst({ where: { companyId, deletedAt: null, parentId: null, name: insensitive(top) }, select: { id: true } });
    topId = found?.id ?? (await tx.materialCategory.create({ data: { companyId, name: top.slice(0, 80) }, select: { id: true } })).id;
    made.set(topKey, topId);
  }
  if (!sub) return topId;
  const subKey = `${topKey}\u0000${sub.toLowerCase()}`;
  let subId = made.get(subKey);
  if (!subId) {
    const found = await tx.materialCategory.findFirst({ where: { companyId, deletedAt: null, parentId: topId, name: insensitive(sub) }, select: { id: true } });
    subId = found?.id ?? (await tx.materialCategory.create({ data: { companyId, name: sub.slice(0, 80), parentId: topId }, select: { id: true } })).id;
    made.set(subKey, subId);
  }
  return subId;
}

// ---------------------------------------------------------------------------
// Suppliers (wholesalers)
// ---------------------------------------------------------------------------

export interface SupplierRow {
  id: string;
  name: string;
  account: string | null;
  /** The columns remembered from the last import (ImportMapping), or null. */
  mapping: unknown;
  lastImportAt: string | null;
  /** Materials with a price from this supplier. */
  prices: number;
  /** Materials whose cost comes from this supplier. */
  materials: number;
  imports: { id: string; fileName: string | null; rows: number; added: number; linked: number; updated: number; unchanged: number; skipped: number; at: string }[];
}

export async function listSuppliers(ctx: RequestContext): Promise<SupplierRow[]> {
  const companyId = requireCompany(ctx);
  const rows = await db.materialSupplier.findMany({
    where: { companyId, deletedAt: null },
    include: {
      _count: { select: { prices: true, materials: { where: { deletedAt: null } } } },
      imports: { orderBy: { createdAt: "desc" }, take: 5 },
    },
    orderBy: { name: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    account: row.account,
    mapping: row.mapping,
    lastImportAt: row.lastImportAt?.toISOString() ?? null,
    prices: row._count.prices,
    materials: row._count.materials,
    imports: row.imports.map((entry) => ({ id: entry.id, fileName: entry.fileName, rows: entry.rows, added: entry.added, linked: entry.linked, updated: entry.updated, unchanged: entry.unchanged, skipped: entry.skipped, at: entry.createdAt.toISOString() })),
  }));
}

export async function saveSupplier(ctx: RequestContext, id: string | null, input: SupplierInput) {
  const companyId = requireCompany(ctx);
  return db.$transaction(async (tx) => {
    const same = await tx.materialSupplier.findFirst({ where: { companyId, deletedAt: null, name: insensitive(input.name), ...(id ? { id: { not: id } } : {}) } });
    if (same) throw conflict(`There's already a supplier called ${same.name}.`);
    let row;
    if (id) {
      const result = await tx.materialSupplier.updateMany({ where: { id, companyId, deletedAt: null }, data: input });
      if (!result.count) throw notFound("Supplier not found");
      row = await tx.materialSupplier.findUniqueOrThrow({ where: { id } });
    } else {
      row = await tx.materialSupplier.create({ data: { companyId, ...input } });
    }
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialSupplier", entityId: row.id, action: id ? "updated" : "created", diff: input });
    return { id: row.id, name: row.name, account: row.account };
  });
}

/**
 * Removes a supplier and its prices. Materials bought from it keep their
 * cost, now as if typed in.
 */
export async function deleteSupplier(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const supplier = await tx.materialSupplier.findFirst({ where: { id, companyId, deletedAt: null } });
    if (!supplier) throw notFound("Supplier not found");
    await tx.materialSupplier.update({ where: { id }, data: { deletedAt: new Date() } });
    const prices = await tx.materialSupplierPrice.deleteMany({ where: { supplierId: id, companyId } });
    const materials = await tx.material.updateMany({ where: { companyId, supplierId: id }, data: { supplierId: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialSupplier", entityId: id, action: "deleted", diff: { name: supplier.name, prices: prices.count, materials: materials.count } });
  });
  return { id, deleted: true };
}

// ---------------------------------------------------------------------------
// One material's prices
// ---------------------------------------------------------------------------

export interface MaterialPrices {
  /** Each supplier's price: the one it's bought from first, then cheapest first. */
  suppliers: { supplierId: string; supplier: string; code: string; description: string | null; tradePrice: number | null; listPrice: number | null; cost: number | null; unit: string | null; updatedAt: string; buyFrom: boolean }[];
  history: { at: string; cost: number | null; previous: number | null; source: string; supplier: string | null }[];
}

const toNumber = (value: { toString(): string } | null) => (value == null ? null : Number(value));

/** A material's prices from each supplier and its cost history. Empty for people who can't see costs. */
export async function materialPrices(ctx: RequestContext, materialId: string): Promise<MaterialPrices> {
  const companyId = requireCompany(ctx);
  if (!canSeeCosts(ctx)) return { suppliers: [], history: [] };
  const material = await db.material.findFirst({ where: { id: materialId, companyId }, select: { supplierId: true } });
  if (!material) throw notFound("Material not found");
  const [prices, history] = await Promise.all([
    db.materialSupplierPrice.findMany({ where: { companyId, materialId, supplier: { deletedAt: null } }, include: { supplier: { select: { name: true } } } }),
    db.materialCostHistory.findMany({ where: { companyId, materialId }, orderBy: { at: "desc" }, take: 30 }),
  ]);
  const supplierNames = new Map(prices.map((price) => [price.supplierId, price.supplier.name]));
  const missing = [...new Set(history.flatMap((entry) => (entry.supplierId && !supplierNames.has(entry.supplierId) ? [entry.supplierId] : [])))];
  if (missing.length) for (const row of await db.materialSupplier.findMany({ where: { id: { in: missing } }, select: { id: true, name: true } })) supplierNames.set(row.id, row.name);
  const suppliers = prices
    .map((price) => {
      const tradePrice = toNumber(price.tradePrice);
      const listPrice = toNumber(price.listPrice);
      return {
        supplierId: price.supplierId,
        supplier: price.supplier.name,
        code: price.code,
        description: price.description,
        tradePrice,
        listPrice,
        cost: tradePrice ?? listPrice,
        unit: price.unit,
        updatedAt: price.updatedAt.toISOString(),
        buyFrom: price.supplierId === material.supplierId,
      };
    })
    .sort((first, second) => Number(second.buyFrom) - Number(first.buyFrom) || (first.cost ?? Infinity) - (second.cost ?? Infinity));
  return {
    suppliers,
    history: history.map((entry) => ({ at: entry.at.toISOString(), cost: toNumber(entry.cost), previous: toNumber(entry.previous), source: entry.source, supplier: entry.supplierId ? (supplierNames.get(entry.supplierId) ?? null) : null })),
  };
}

/**
 * Buy from: the material's cost comes from this supplier's price (trade,
 * else list) from now on, and follows their next files. Null: the cost
 * stays as it is, as if typed in.
 */
export async function setBuyFrom(ctx: RequestContext, materialId: string, supplierId: string | null) {
  const companyId = requireCompany(ctx);
  const changed = await db.$transaction(async (tx) => {
    const material = await tx.material.findFirst({ where: { id: materialId, companyId, deletedAt: null } });
    if (!material) throw notFound("Material not found");
    if (!supplierId) {
      await tx.material.update({ where: { id: materialId }, data: { supplierId: null } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Material", entityId: materialId, action: "updated", diff: { name: material.name, buyFrom: null } });
      return false;
    }
    const price = await tx.materialSupplierPrice.findFirst({ where: { companyId, materialId, supplierId, supplier: { deletedAt: null } }, include: { supplier: { select: { name: true } } } });
    if (!price) throw notFound("That supplier has no price for this material");
    const cost = toNumber(price.tradePrice ?? price.listPrice);
    const previous = toNumber(material.cost);
    await tx.material.update({ where: { id: materialId }, data: { supplierId, cost, costUpdatedAt: new Date(), ...(price.unit ? { unit: price.unit } : {}) } });
    if (cost !== previous) await tx.materialCostHistory.create({ data: { companyId, materialId, supplierId, cost, previous, source: "SUPPLIER", userId: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Material", entityId: materialId, action: "updated", diff: { name: material.name, buyFrom: price.supplier.name, cost, previous } });
    return cost !== previous;
  });
  if (changed) await emitCostsChanged(companyId, ctx.userId, [materialId]);
  return materialPrices(ctx, materialId);
}

// ---------------------------------------------------------------------------
// Bulk changes: the brand and/or category of many materials at once
// ---------------------------------------------------------------------------

/**
 * Sets the brand and/or category of the ticked materials, or of every one
 * matching the list's filters ("ZIP" starting the name → brand Zip). Only
 * those two fields change; one activity entry says what and how many.
 */
export async function bulkChange(ctx: RequestContext, input: BulkInput) {
  const companyId = requireCompany(ctx);
  if (input.brand.mode === "keep" && input.category.mode === "keep") throw badRequest("Pick a brand or a category to change");
  return db.$transaction(
    async (tx) => {
      const data: { brandId?: string | null; categoryId?: string | null } = {};
      let brandName: string | null = null;
      let categoryName: string | null = null;

      if (input.brand.mode === "set") {
        const brand = await tx.materialBrand.findFirst({ where: { id: input.brand.id, companyId, deletedAt: null } });
        if (!brand) throw notFound("Brand not found");
        data.brandId = brand.id;
        brandName = brand.name;
      } else if (input.brand.mode === "new") {
        const name = capitalWords(input.brand.name.slice(0, 60));
        const same = await tx.materialBrand.findFirst({ where: { companyId, deletedAt: null, name: insensitive(name) } });
        const brand = same ?? (await tx.materialBrand.create({ data: { companyId, name } }));
        if (!same) await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialBrand", entityId: brand.id, action: "created", diff: { name } });
        data.brandId = brand.id;
        brandName = brand.name;
      } else if (input.brand.mode === "clear") {
        data.brandId = null;
      }

      if (input.category.mode === "set") {
        const category = await tx.materialCategory.findFirst({ where: { id: input.category.id, companyId, deletedAt: null }, include: { parent: { select: { name: true } } } });
        if (!category) throw notFound("Category not found");
        data.categoryId = category.id;
        categoryName = [category.parent?.name, category.name].filter(Boolean).join(" › ");
      } else if (input.category.mode === "new") {
        const made = await saveCategoryIn(tx, ctx, companyId, { name: input.category.name, parentId: input.category.parentId });
        data.categoryId = made.id;
        categoryName = made.path;
      } else if (input.category.mode === "clear") {
        data.categoryId = null;
      }

      const where = input.ids ? { companyId, deletedAt: null, id: { in: input.ids } } : materialWhere(companyId, input.filter, ctx.userId);
      const result = await tx.material.updateMany({ where, data });
      await audit(tx, {
        blockId: MOD,
        actorId: ctx.userId,
        companyId,
        entityType: "Materials",
        entityId: companyId,
        action: "bulk_changed",
        diff: {
          materials: result.count,
          ...(input.brand.mode !== "keep" ? { brand: brandName ?? "none" } : {}),
          ...(input.category.mode !== "keep" ? { category: categoryName ?? "none" } : {}),
          ...(input.filter ? { matching: input.filter.q ?? "", startsWith: !!input.filter.starts } : {}),
        },
      });
      return { changed: result.count, brand: brandName, category: categoryName };
    },
    { timeout: 120_000 },
  );
}
