// Public service API of the materials block (core, docs/materials-block.md §1):
// the business's own list of the things it installs, their brands and families.
// Quotes' price list items point at a material and add the money; the Handover
// Block lists materials per job.

import { app, capitalWords, conflict, notFound, requireCompany, type RequestContext } from "@grid/core";
import { attachFile, audit, db, pictureFolder, pictureUrl, purgeStoredFile, removePicture, savePicture, type Prisma, type Tx } from "@grid/db";
import { tradeForCompany } from "./trades";
import { priceBookName } from "./words";
import type { BrandDetailsInput, BrandInput, BrandSupportInput, ListQuery, MaterialInput, SameQuery } from "./validation";

const MOD = "materials";

export interface MaterialRow {
  id: string;
  name: string;
  itemType: string | null;
  brandId: string | null;
  brand: string | null;
  familyId: string | null;
  family: string | null;
  model: string | null;
  finish: string | null;
  size: string | null;
  link: string | null;
  trade: string;
  photoFileId: string | null;
  swatch: string | null;
  notes: string | null;
  categoryId: string | null;
  /** "Cable › TPS". */
  category: string | null;
  /** What one unit costs, ex tax. Null when there's none, or for people without `materials.costs.view`. */
  cost: number | null;
  unit: string;
  /** The supplier the cost comes from (null: typed in by hand). */
  supplierId: string | null;
  supplier: string | null;
  barcode: string | null;
  /** Removed from the list (kept for the price list and jobs that use it). */
  removed: boolean;
}

/**
 * Payload of "materials.changed": the price list keeps each material item's
 * name ("Iconic double switch, White") in step with its material.
 */
export interface MaterialChangedEvent {
  companyId: string;
  materialId: string;
  /** priceBookName(): the name with its finish. */
  name: string;
}

const include = {
  brand: { select: { name: true, deletedAt: true } },
  family: { select: { name: true, deletedAt: true } },
  category: { select: { name: true, deletedAt: true, parent: { select: { name: true, deletedAt: true } } } },
  supplier: { select: { name: true, deletedAt: true } },
} as const;
type MaterialRecord = Prisma.MaterialGetPayload<{ include: typeof include }>;

/** May this person see what materials cost? */
export const canSeeCosts = (ctx: RequestContext) => ctx.permissions.has("materials.costs.view");

function toRow(material: MaterialRecord, showCost = false): MaterialRow {
  const brand = material.brand && !material.brand.deletedAt ? material.brand : null;
  const family = material.family && !material.family.deletedAt ? material.family : null;
  const category = material.category && !material.category.deletedAt ? material.category : null;
  const parent = category?.parent && !category.parent.deletedAt ? category.parent : null;
  const supplier = material.supplier && !material.supplier.deletedAt ? material.supplier : null;
  return {
    id: material.id,
    name: material.name,
    itemType: material.itemType,
    brandId: brand ? material.brandId : null,
    brand: brand?.name ?? null,
    familyId: family ? material.familyId : null,
    family: family?.name ?? null,
    model: material.model,
    finish: material.finish,
    size: material.size,
    link: material.link,
    trade: material.trade,
    photoFileId: material.photoFileId,
    swatch: material.swatch,
    notes: material.notes,
    categoryId: category ? material.categoryId : null,
    category: category ? [parent?.name, category.name].filter(Boolean).join(" › ") : null,
    cost: showCost && material.cost != null ? Number(material.cost) : null,
    unit: material.unit,
    supplierId: supplier ? material.supplierId : null,
    supplier: supplier?.name ?? null,
    barcode: material.barcode,
    removed: !!material.deletedAt,
  };
}

const words = (query: string | undefined) => (query ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 6);
const insensitive = (value: string) => ({ equals: value, mode: "insensitive" as const });

/** Which materials match a search: name, type, brand, family, model or finish. */
export function materialSearch(query: string | undefined, supplierId?: string): Prisma.MaterialWhereInput[] {
  return words(query).map((word) => ({
    OR: [
      { name: { contains: word, mode: "insensitive" as const } },
      { itemType: { contains: word, mode: "insensitive" as const } },
      { model: { contains: word, mode: "insensitive" as const } },
      { finish: { contains: word, mode: "insensitive" as const } },
      { brand: { name: { contains: word, mode: "insensitive" as const }, deletedAt: null } },
      { family: { name: { contains: word, mode: "insensitive" as const }, deletedAt: null } },
      { category: { name: { contains: word, mode: "insensitive" as const }, deletedAt: null } },
      { barcode: word },
      { supplierPrices: { some: { code: { equals: word, mode: "insensitive" as const } } } },
      // With a supplier picked, their own description and part of their code count too.
      ...(supplierId
        ? [
            {
              supplierPrices: {
                some: {
                  supplierId,
                  OR: [{ description: { contains: word, mode: "insensitive" as const } }, { code: { contains: word, mode: "insensitive" as const } }],
                },
              },
            },
          ]
        : []),
    ],
  }));
}

/**
 * Which materials a list's filters pick: search, trade, family, category
 * (with its subcategories, or "none"), brand (or "none") and supplier
 * (materials on their price list). Shared by the
 * list, its count and bulk changes, so "all that match" means the same.
 */
export function materialWhere(companyId: string, options: ListQuery = {}, userId?: string): Prisma.MaterialWhereInput {
  const and: Prisma.MaterialWhereInput[] = [...materialSearch(options.q, options.supplier)];
  if (options.supplier) and.push({ supplierPrices: { some: { supplierId: options.supplier, supplier: { deletedAt: null } } } });
  if (options.ids) and.push({ id: { in: options.ids } });
  // The Favourites chip: just this person's own.
  if (options.favourites === "only" && userId) and.push({ favourites: { some: { userId } } });
  // "Starts with": the name begins with the search ("ZIP" but not "EZIPIT").
  if (options.starts && options.q?.trim()) and.push({ name: { startsWith: options.q.trim(), mode: "insensitive" } });
  if (options.category === "none") and.push({ OR: [{ categoryId: null }, { category: { deletedAt: { not: null } } }] });
  else if (options.category) and.push({ category: { deletedAt: null, OR: [{ id: options.category }, { parentId: options.category }] } });
  if (options.brand === "none") and.push({ OR: [{ brandId: null }, { brand: { deletedAt: { not: null } } }] });
  else if (options.brand) and.push({ brandId: options.brand, brand: { deletedAt: null } });
  return {
    companyId,
    deletedAt: null,
    ...(options.trade ? { trade: options.trade } : {}),
    ...(options.family ? { familyId: options.family } : {}),
    AND: and,
  };
}

/** A material in a list, with whether it's one of this person's Favourites. */
export type MaterialListRow = MaterialRow & { favourite: boolean };

export async function listMaterials(ctx: RequestContext, options: ListQuery = {}): Promise<MaterialListRow[]> {
  const companyId = requireCompany(ctx);
  const where = materialWhere(companyId, options, ctx.userId);
  const orderBy = [{ name: "asc" as const }, { finish: "asc" as const }];
  const showCost = canSeeCosts(ctx);
  if (options.favourites === "first") {
    // Two lists, so a long list can never push Favourites off the end.
    const mine = { favourites: { some: { userId: ctx.userId } } };
    const [favourites, others] = await Promise.all([
      db.material.findMany({ where: { AND: [where, mine] }, include, orderBy, take: 200 }),
      db.material.findMany({ where: { AND: [where, { favourites: { none: { userId: ctx.userId } } }] }, include, orderBy, take: 500 }),
    ]);
    return [...favourites.map((row) => ({ ...toRow(row, showCost), favourite: true })), ...others.map((row) => ({ ...toRow(row, showCost), favourite: false }))];
  }
  const rows = await db.material.findMany({ where, include, orderBy, take: 500 });
  const favouriteIds = await favouriteMaterialIds(ctx, rows.map((row) => row.id));
  return rows.map((row) => ({ ...toRow(row, showCost), favourite: favouriteIds.has(row.id) }));
}

/** How many materials match the filters (the list shows the first 500). */
export async function countMaterials(ctx: RequestContext, options: ListQuery = {}): Promise<{ count: number }> {
  return { count: await db.material.count({ where: materialWhere(requireCompany(ctx), options, ctx.userId) }) };
}

// ---------------------------------------------------------------------
// Favourites: each person's own (docs/materials-block.md §7)
// ---------------------------------------------------------------------

/**
 * Which materials are this person's Favourites in this business (of the ids
 * given, or all of them). Removed materials are left out.
 */
export async function favouriteMaterialIds(ctx: RequestContext, materialIds?: string[]): Promise<Set<string>> {
  const companyId = requireCompany(ctx);
  if (materialIds && !materialIds.length) return new Set();
  const rows = await db.materialFavourite.findMany({
    where: {
      companyId,
      userId: ctx.userId,
      material: { companyId, deletedAt: null },
      ...(materialIds ? { materialId: { in: [...new Set(materialIds)] } } : {}),
    },
    select: { materialId: true },
  });
  return new Set(rows.map((row) => row.materialId));
}

/**
 * Star or un-star a material for this person. Safe to repeat. Not written to
 * Activity: it's the person's own setting, like their favourite icons.
 */
export async function setFavourite(ctx: RequestContext, materialId: string, favourite: boolean): Promise<{ id: string; favourite: boolean }> {
  const companyId = requireCompany(ctx);
  // Only this business's materials (never trust the id to pick the business).
  const material = await db.material.findFirst({ where: { id: materialId, companyId, deletedAt: null }, select: { id: true } });
  if (!material) throw notFound("Material not found");
  if (favourite) {
    await db.materialFavourite.upsert({
      where: { userId_materialId: { userId: ctx.userId, materialId } },
      create: { companyId, userId: ctx.userId, materialId },
      update: {},
    });
  } else {
    await db.materialFavourite.deleteMany({ where: { companyId, userId: ctx.userId, materialId } });
  }
  return { id: materialId, favourite };
}

/** One material, removed ones too (a price list item or job may still name it). */
export async function getMaterial(ctx: RequestContext, id: string): Promise<MaterialRow> {
  const companyId = requireCompany(ctx);
  const row = await db.material.findFirst({ where: { id, companyId }, include });
  if (!row) throw notFound("Material not found");
  return toRow(row, canSeeCosts(ctx));
}

/** Materials by id, for other Blocks' lists (removed ones included). */
export async function materialsById(ctx: RequestContext, ids: string[]): Promise<Map<string, MaterialRow>> {
  const companyId = requireCompany(ctx);
  if (!ids.length) return new Map();
  const rows = await db.material.findMany({ where: { companyId, id: { in: [...new Set(ids)] } }, include });
  return new Map(rows.map((row) => [row.id, toRow(row, canSeeCosts(ctx))]));
}

/**
 * A business's materials by id without a signed-in person: the handover
 * PDF made in the background and the client's handover link.
 */
export async function materialsForCompany(companyId: string, ids: string[]): Promise<Map<string, MaterialRow>> {
  if (!ids.length) return new Map();
  const rows = await db.material.findMany({ where: { companyId, id: { in: [...new Set(ids)] } }, include });
  return new Map(rows.map((row) => [row.id, toRow(row)]));
}

/** Ids of the business's materials matching a search or a brand, for other Blocks' filters. */
export async function materialIdsMatching(ctx: RequestContext, options: { q?: string; brand?: string }): Promise<string[]> {
  const companyId = requireCompany(ctx);
  const rows = await db.material.findMany({
    where: {
      companyId,
      ...(options.brand === "none"
        ? { OR: [{ brandId: null }, { brand: { deletedAt: { not: null } } }] }
        : options.brand
          ? { brandId: options.brand, brand: { deletedAt: null } }
          : {}),
      AND: materialSearch(options.q),
    },
    select: { id: true },
    take: 2000,
  });
  return rows.map((row) => row.id);
}

/** A material of this business that can be picked (not removed), or 404. */
export async function requireMaterial(ctx: RequestContext, id: string, tx: Tx = db): Promise<MaterialRow> {
  const companyId = requireCompany(ctx);
  const row = await tx.material.findFirst({ where: { id, companyId, deletedAt: null }, include });
  if (!row) throw notFound("Material not found");
  return toRow(row);
}

/** The material page: the material and the rest of its family. */
export async function materialPage(ctx: RequestContext, id: string) {
  const [material, favourites] = await Promise.all([getMaterial(ctx, id), favouriteMaterialIds(ctx, [id])]);
  const family = material.familyId ? (await listMaterials(ctx, { family: material.familyId })).filter((other) => other.id !== id) : [];
  return { material: { ...material, favourite: favourites.has(id) }, family };
}

/** What the form suggests as you type: item types, finishes and family names already used, and the trade new materials start with. */
export async function suggestions(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const [types, finishes, families, trade] = await Promise.all([
    db.material.findMany({ where: { companyId, deletedAt: null, itemType: { not: null } }, distinct: ["itemType"], select: { itemType: true }, orderBy: { itemType: "asc" }, take: 300 }),
    db.material.findMany({ where: { companyId, deletedAt: null, finish: { not: null } }, distinct: ["finish"], select: { finish: true }, orderBy: { finish: "asc" }, take: 300 }),
    db.materialFamily.findMany({ where: { companyId, deletedAt: null }, select: { name: true }, orderBy: { name: "asc" }, take: 500 }),
    defaultTrade(ctx),
  ]);
  return {
    trade,
    canSeeCosts: canSeeCosts(ctx),
    itemTypes: types.map((row) => row.itemType!),
    finishes: finishes.map((row) => row.finish!),
    families: families.map((row) => row.name),
  };
}

/** The trade new materials start with: the business's own. */
export async function defaultTrade(ctx: RequestContext): Promise<string> {
  const companyId = requireCompany(ctx);
  const company = await db.company.findUnique({ where: { id: companyId }, select: { tradeProfile: true } });
  return tradeForCompany(company?.tradeProfile);
}

/**
 * A material already in the list that looks the same: same brand, same model
 * (or the same name when there's no model) and the same finish. Grid warns
 * about it but doesn't stop you (docs/materials-block.md §1).
 */
export async function sameMaterial(ctx: RequestContext, query: SameQuery): Promise<MaterialRow | null> {
  const companyId = requireCompany(ctx);
  const model = query.model?.trim();
  const finish = query.finish?.trim();
  const row = await db.material.findFirst({
    where: {
      companyId,
      deletedAt: null,
      ...(query.not ? { id: { not: query.not } } : {}),
      brandId: query.brandId ?? null,
      AND: [
        model ? { model: insensitive(model) } : { name: insensitive(query.name.trim()), model: null },
        finish ? { finish: insensitive(finish) } : { finish: null },
      ],
    },
    include,
  });
  return row ? toRow(row) : null;
}

/** An existing family with this name, or a new one. */
async function familyId(tx: Tx, companyId: string, name: string | null): Promise<string | null> {
  if (!name) return null;
  const found = await tx.materialFamily.findFirst({ where: { companyId, deletedAt: null, name: insensitive(name) }, select: { id: true } });
  if (found) return found.id;
  return (await tx.materialFamily.create({ data: { companyId, name }, select: { id: true } })).id;
}

/**
 * Payload of "materials.costsChanged": these materials' costs changed (typed
 * in, a supplier's file, or the supplier they're bought from). The price list
 * keeps its material items' cost in step (docs/materials-block.md §6).
 */
export interface MaterialCostsChangedEvent {
  companyId: string;
  materialIds: string[];
}

export async function emitCostsChanged(companyId: string, actorId: string | null, materialIds: string[]) {
  if (!materialIds.length) return;
  const payload: MaterialCostsChangedEvent = { companyId, materialIds };
  await app().events.emit("materials.costsChanged", payload, { emittedBy: MOD, companyId, actorId });
}

/** Materials' costs by id (ex tax, per unit), whoever is asking: for the price list to keep in step. */
export async function materialCosts(companyId: string, ids: string[]): Promise<Map<string, { cost: number | null; unit: string }>> {
  if (!ids.length) return new Map();
  const rows = await db.material.findMany({ where: { companyId, id: { in: [...new Set(ids)] } }, select: { id: true, cost: true, unit: true } });
  return new Map(rows.map((row) => [row.id, { cost: row.cost == null ? null : Number(row.cost), unit: row.unit }]));
}

/** A category of this business that's still on the list, or 404. */
async function requireCategory(tx: Tx, companyId: string, id: string | null) {
  if (!id) return;
  if (!(await tx.materialCategory.count({ where: { id, companyId, deletedAt: null } }))) throw notFound("Category not found");
}

async function emitChanged(ctx: RequestContext, row: MaterialRow) {
  const companyId = requireCompany(ctx);
  const payload: MaterialChangedEvent = { companyId, materialId: row.id, name: priceBookName(row) };
  await app().events.emit("materials.changed", payload, { emittedBy: MOD, companyId, actorId: ctx.userId });
}

export async function saveMaterial(ctx: RequestContext, id: string | null, input: MaterialInput): Promise<MaterialRow> {
  const companyId = requireCompany(ctx);
  const saved = await db.$transaction(async (tx) => {
    if (input.brandId && !(await tx.materialBrand.count({ where: { id: input.brandId, companyId, deletedAt: null } }))) throw notFound("Brand not found");
    const before = id ? await tx.material.findFirst({ where: { id, companyId, deletedAt: null } }) : null;
    if (id && !before) throw notFound("Material not found");
    // A new photo is attached to this Block; one replaced or taken off goes straight away.
    if (input.photoFileId && input.photoFileId !== before?.photoFileId) await attachFile(tx, input.photoFileId, { companyId, userId: ctx.userId, blockId: MOD });
    if (before?.photoFileId && before.photoFileId !== input.photoFileId) await purgeStoredFile(tx, before.photoFileId);
    await requireCategory(tx, companyId, input.categoryId);
    const { family, cost, ...fields } = input;
    // The cost only changes for someone who can see costs, and only when it's sent.
    const previous = before?.cost == null ? null : Number(before.cost);
    const costChanged = canSeeCosts(ctx) && cost !== undefined && cost !== previous;
    const data = {
      ...fields,
      familyId: await familyId(tx, companyId, family),
      // Typed in by hand: it no longer comes from a supplier.
      ...(costChanged ? { cost, supplierId: null, costUpdatedAt: new Date() } : {}),
    };
    const row = id
      ? await tx.material.update({ where: { id }, data, include })
      : await tx.material.create({ data: { companyId, ...data }, include });
    if (costChanged) await tx.materialCostHistory.create({ data: { companyId, materialId: row.id, cost: cost ?? null, previous, source: "MANUAL", userId: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Material", entityId: row.id, action: id ? "updated" : "created", diff: { ...input, ...(costChanged ? {} : { cost: undefined }) } as Prisma.InputJsonValue });
    return { row: toRow(row, canSeeCosts(ctx)), costChanged };
  });
  await emitChanged(ctx, saved.row);
  if (saved.costChanged) await emitCostsChanged(companyId, ctx.userId, [saved.row.id]);
  return saved.row;
}

/**
 * Removes a material from the list. It's kept (with its photo) for price list
 * items, quotes and jobs that already use it.
 */
export async function deleteMaterial(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const row = await tx.material.findFirst({ where: { id, companyId, deletedAt: null } });
    if (!row) throw notFound("Material not found");
    await tx.material.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Material", entityId: id, action: "deleted", diff: { name: row.name, finish: row.finish } });
  });
  return { id, deleted: true };
}

/** /api/files asks this: a material's photo is seen by anyone in the business who can see materials. */
export async function canReadMaterialFile(ctx: RequestContext, fileId: string): Promise<boolean> {
  if (!ctx.companyId || !ctx.permissions.has("materials.view")) return false;
  return !!(await db.material.findFirst({ where: { companyId: ctx.companyId, photoFileId: fileId }, select: { id: true } }));
}

// Brands (Clipsal, HPM…): a list per business that materials pick from.

export interface BrandRow extends BrandDetails {
  /** How many materials use it. */
  materials: number;
}

/** The business's brands, A–Z, with their logo, details and how many materials use each (Settings › Brands). */
export async function listBrands(ctx: RequestContext): Promise<BrandRow[]> {
  const companyId = requireCompany(ctx);
  const brands = await db.materialBrand.findMany({
    where: { companyId, deletedAt: null },
    include: { _count: { select: { materials: { where: { deletedAt: null } } } } },
    orderBy: { name: "asc" },
  });
  return brands.map((brand) => ({ ...details(brand), materials: brand._count.materials }));
}

export async function saveBrand(ctx: RequestContext, id: string | null, input: BrandInput) {
  const companyId = requireCompany(ctx);
  const brand = await db.$transaction(async (tx) => {
    const same = await tx.materialBrand.findFirst({ where: { companyId, deletedAt: null, name: insensitive(input.name), ...(id ? { id: { not: id } } : {}) } });
    if (same) throw conflict(`There's already a brand called ${same.name}.`);
    let row;
    if (id) {
      const result = await tx.materialBrand.updateMany({ where: { id, companyId, deletedAt: null }, data: { name: input.name } });
      if (!result.count) throw notFound("Brand not found");
      row = await tx.materialBrand.findUniqueOrThrow({ where: { id } });
    } else {
      row = await tx.materialBrand.create({ data: { companyId, name: input.name } });
    }
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialBrand", entityId: row.id, action: id ? "updated" : "created", diff: { name: input.name } });
    return { id: row.id, name: row.name };
  });
  return brand;
}

/** A brand with its logo and the maker's support details (Settings › Brands, the assets page's brand card). */
export interface BrandDetails {
  id: string;
  name: string;
  /** Where its logo is shown from (/api/pictures/brands/…), or null. */
  logoUrl: string | null;
  website: string | null;
  supportUrl: string | null;
  supportPhone: string | null;
  supportEmail: string | null;
  notes: string | null;
}

type BrandRecord = Omit<BrandDetails, "logoUrl"> & { logoKey: string | null };

const details = (row: BrandRecord): BrandDetails => ({
  id: row.id,
  name: row.name,
  logoUrl: pictureUrl(row.logoKey),
  website: row.website,
  supportUrl: row.supportUrl,
  supportPhone: row.supportPhone,
  supportEmail: row.supportEmail,
  notes: row.notes,
});

/** Brands by id, with their support details (for other Blocks' pages). */
export async function brandsById(companyId: string, ids: string[]): Promise<Map<string, BrandDetails>> {
  if (!ids.length) return new Map();
  const rows = await db.materialBrand.findMany({ where: { companyId, id: { in: [...new Set(ids)] }, deletedAt: null } });
  return new Map(rows.map((row) => [row.id, details(row)]));
}

/**
 * The brand with this name, made when there isn't one yet (typing a new
 * make on an asset adds it to the list, as Docket does). Inside the
 * caller's transaction. Null for a blank name.
 */
export async function brandForName(tx: Tx, companyId: string, userId: string, name: string | null): Promise<string | null> {
  const clean = name?.trim();
  if (!clean) return null;
  const same = await tx.materialBrand.findFirst({ where: { companyId, deletedAt: null, name: insensitive(clean) }, select: { id: true } });
  if (same) return same.id;
  const row = await tx.materialBrand.create({ data: { companyId, name: capitalWords(clean.slice(0, 60)) } });
  await audit(tx, { blockId: MOD, actorId: userId, companyId, entityType: "MaterialBrand", entityId: row.id, action: "created", diff: { name: row.name, from: "an asset" } });
  return row.id;
}

/** Sets the maker's support site, phone, email and notes, once for every asset of the brand. */
export async function saveBrandSupport(ctx: RequestContext, id: string, input: BrandSupportInput): Promise<BrandDetails> {
  const companyId = requireCompany(ctx);
  return db.$transaction(async (tx) => {
    const before = await tx.materialBrand.findFirst({ where: { id, companyId, deletedAt: null } });
    if (!before) throw notFound("Brand not found");
    const row = await tx.materialBrand.update({ where: { id }, data: input });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialBrand", entityId: id, action: "updated", diff: { name: row.name, ...input } });
    return details(row);
  });
}

/**
 * Settings › Brands: the name and the maker's details saved together.
 * A new brand when `id` is null.
 */
export async function saveBrandDetails(ctx: RequestContext, id: string | null, input: BrandDetailsInput): Promise<BrandDetails> {
  const companyId = requireCompany(ctx);
  const { name, ...support } = input;
  return db.$transaction(async (tx) => {
    const same = await tx.materialBrand.findFirst({ where: { companyId, deletedAt: null, name: insensitive(name), ...(id ? { id: { not: id } } : {}) } });
    if (same) throw conflict(`There's already a brand called ${same.name}.`);
    let row;
    if (id) {
      const result = await tx.materialBrand.updateMany({ where: { id, companyId, deletedAt: null }, data: { name, ...support } });
      if (!result.count) throw notFound("Brand not found");
      row = await tx.materialBrand.findUniqueOrThrow({ where: { id } });
    } else {
      row = await tx.materialBrand.create({ data: { companyId, name, ...support } });
    }
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialBrand", entityId: row.id, action: id ? "updated" : "created", diff: input });
    return details(row);
  });
}

/** A brand's logo (or none). Kept whole in its square; the old file is deleted after. */
export async function setBrandLogo(ctx: RequestContext, id: string, data: Buffer | null): Promise<{ pictureUrl: string | null }> {
  const companyId = requireCompany(ctx);
  if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound("Brand not found");
  const key = data ? await savePicture(pictureFolder.brands(companyId), data, "contain") : null;
  let previous: string | null = null;
  try {
    previous = await db.$transaction(async (tx) => {
      const brand = await tx.materialBrand.findFirst({ where: { id, companyId, deletedAt: null }, select: { logoKey: true, name: true } });
      if (!brand) throw notFound("Brand not found");
      await tx.materialBrand.update({ where: { id }, data: { logoKey: key } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialBrand", entityId: id, action: key ? "picture_changed" : "picture_removed", diff: { name: brand.name } });
      return brand.logoKey;
    });
  } catch (error) {
    await removePicture(key).catch(() => {});
    throw error;
  }
  if (previous && previous !== key) await removePicture(previous).catch((error) => console.error("[pictures] couldn't delete an old brand logo", error));
  return { pictureUrl: pictureUrl(key) };
}

/** May this person see this logo? Only their business's brands' logos, removed brands too. */
export async function canSeeBrandLogo(ctx: RequestContext, key: string): Promise<boolean> {
  if (!ctx.companyId || !key.startsWith(`pictures/${pictureFolder.brands(ctx.companyId)}/`)) return false;
  return !!(await db.materialBrand.findFirst({ where: { companyId: ctx.companyId, logoKey: key }, select: { id: true } }));
}

/** Removes a brand from the list. Its materials stay, without a brand. */
export async function deleteBrand(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const brand = await tx.materialBrand.findFirst({ where: { id, companyId, deletedAt: null } });
    if (!brand) throw notFound("Brand not found");
    await tx.materialBrand.update({ where: { id }, data: { deletedAt: new Date() } });
    const materials = await tx.material.updateMany({ where: { brandId: id, companyId }, data: { brandId: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialBrand", entityId: id, action: "deleted", diff: { name: brand.name, materials: materials.count } });
  });
  return { id, deleted: true };
}
