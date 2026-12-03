// Bringing in a supplier's price list (docs/materials-block.md §6). The file
// is read on the phone or computer (import.ts); the rows come here twice:
// once to show what would happen, once to save. Both work it out the same
// way from what's in the database, so the preview is what you get.

import { randomUUID } from "node:crypto";
import { badRequest, capitalWords, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Prisma, type Tx } from "@grid/db";
import { z } from "zod";
import { categoryPath, costChangePercent, IMPORT_FIELDS, roundCost, type ImportRow } from "./import";
import { categoryForPath } from "./prices";
import { defaultTrade, emitCostsChanged } from "./service";
import { TRADE_IDS } from "./trades";

const MOD = "materials";

const text = (max: number) => z.string().trim().max(max).nullable();
const price = z.number().min(0).max(1e9).nullable();

export const importSchema = z
  .object({
    /** An existing supplier, or a new one by name. */
    supplierId: z.string().uuid().nullable().default(null),
    supplierName: z.string().trim().max(80).nullable().default(null),
    fileName: z.string().trim().max(300).nullable().default(null),
    mapping: z
      .object({
        columns: z.partialRecord(z.enum(IMPORT_FIELDS.map((field) => field.key) as [string, ...string[]]), z.string().max(200)),
        pricesIncludeTax: z.boolean(),
        taxPercent: z.number().min(0).max(100),
        brandFromDescription: z.boolean().optional(),
      })
      .strict(),
    /** The trade new materials get. Left out: the business's own. */
    trade: z.enum(TRADE_IDS as [string, ...string[]]).nullable().default(null),
    rows: z.array(
      z
        .object({
          line: z.number().int().min(1),
          code: z.string().trim().min(1).max(100),
          description: text(300),
          brand: text(60),
          model: text(120),
          category: text(80),
          subcategory: text(80),
          unit: text(20),
          barcode: text(40),
          tradePrice: price,
          listPrice: price,
          cost: z.number().min(0).max(1e9),
        })
        .strict(),
    ),
    /** Rows the page left out (no code or price), only counted. */
    skipped: z.number().int().min(0).default(0),
  })
  .strict();

export type ImportInput = z.infer<typeof importSchema>;

/** What one row does. */
type Action =
  /** A new material, bought from this supplier. */
  | { kind: "add"; row: ImportRow }
  /** A material already in the list (same maker's part number or barcode) gets this supplier's price. */
  | { kind: "link"; row: ImportRow; material: Known; costMoves: boolean }
  /** This supplier's price again: the price is updated, and the cost when it's bought from them. */
  | { kind: "price"; row: ImportRow; material: Known; priceId: string; costMoves: boolean; priceMoves: boolean };

interface Known {
  id: string;
  name: string;
  finish: string | null;
  cost: number | null;
  supplierId: string | null;
  categoryId: string | null;
}

const lower = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();
const toNumber = (value: { toString(): string } | null) => (value == null ? null : Number(value));
const same = (first: number | null, second: number | null) => (first == null ? second == null : second != null && roundCost(first) === roundCost(second));

/** Works out what each row would do. */
async function plan(tx: Tx, companyId: string, supplierId: string | null, rows: ImportRow[]): Promise<Action[]> {
  const select = { id: true, name: true, finish: true, cost: true, supplierId: true, categoryId: true, model: true, barcode: true, brand: { select: { name: true } } } as const;
  const known = (row: { id: string; name: string; finish: string | null; cost: Prisma.Decimal | null; supplierId: string | null; categoryId: string | null }): Known => ({
    id: row.id,
    name: row.name,
    finish: row.finish,
    cost: toNumber(row.cost),
    supplierId: row.supplierId,
    categoryId: row.categoryId,
  });

  // This supplier's prices already in Grid, by their code.
  const prices = supplierId
    ? await tx.materialSupplierPrice.findMany({ where: { supplierId, companyId, material: { deletedAt: null } }, include: { material: { select } } })
    : [];
  const byCode = new Map(prices.map((entry) => [lower(entry.code), entry]));

  // Materials another supplier's file (or a person) already added: found by the maker's part number or barcode.
  const models = [...new Set(rows.flatMap((row) => (row.model ? [row.model] : [])))];
  const barcodes = [...new Set(rows.flatMap((row) => (row.barcode ? [row.barcode] : [])))];
  const others = models.length || barcodes.length
    ? await tx.material.findMany({
        where: { companyId, deletedAt: null, OR: [...(models.length ? [{ model: { in: models, mode: "insensitive" as const } }] : []), ...(barcodes.length ? [{ barcode: { in: barcodes } }] : [])] },
        select,
      })
    : [];
  const byBarcode = new Map(others.flatMap((row) => (row.barcode ? [[row.barcode, row] as const] : [])));
  const byModel = new Map<string, typeof others>();
  for (const row of others) if (row.model) byModel.set(lower(row.model), [...(byModel.get(lower(row.model)) ?? []), row]);

  // A material only gets one new link per import, so two lines can't both claim it.
  const claimed = new Set<string>(prices.map((entry) => entry.materialId));
  const costMoves = (material: Known, cost: number) => (material.supplierId ? material.supplierId === supplierId : material.cost == null) && !same(material.cost, cost);

  return rows.map((row): Action => {
    const existing = byCode.get(lower(row.code));
    if (existing) {
      const material = known(existing.material);
      return {
        kind: "price",
        row,
        material,
        priceId: existing.id,
        costMoves: costMoves(material, row.cost),
        priceMoves: !same(toNumber(existing.tradePrice), row.tradePrice) || !same(toNumber(existing.listPrice), row.listPrice),
      };
    }
    const candidates = [
      ...(row.barcode && byBarcode.get(row.barcode) ? [byBarcode.get(row.barcode)!] : []),
      // Same part number, and the same brand when both have one.
      ...(row.model ? (byModel.get(lower(row.model)) ?? []).filter((other) => !row.brand || !other.brand || lower(other.brand.name) === lower(row.brand)) : []),
    ];
    const match = candidates.find((candidate) => !claimed.has(candidate.id));
    if (match) {
      claimed.add(match.id);
      const material = known(match);
      return { kind: "link", row, material, costMoves: costMoves(material, row.cost) };
    }
    return { kind: "add", row };
  });
}

const materialName = (material: Known) => (material.finish ? `${material.name}, ${material.finish}` : material.name);

/** A supplier of this business, or 404. */
async function requireSupplier(tx: Tx, companyId: string, id: string) {
  const supplier = await tx.materialSupplier.findFirst({ where: { id, companyId, deletedAt: null } });
  if (!supplier) throw notFound("Supplier not found");
  return supplier;
}

const SAMPLE = 200;

/** What importing would do, without saving anything. */
export async function previewImport(ctx: RequestContext, input: ImportInput) {
  const companyId = requireCompany(ctx);
  if (input.supplierId) await requireSupplier(db, companyId, input.supplierId);
  else if (!input.supplierName) throw badRequest("Pick a supplier or give a new one a name");
  const actions = await plan(db, companyId, input.supplierId, input.rows);

  const added = actions.filter((action) => action.kind === "add");
  const linked = actions.filter((action) => action.kind === "link");
  const prices = actions.filter((action) => action.kind === "price");
  const costChanges = [...linked, ...prices]
    .filter((action) => action.costMoves)
    .map((action) => ({ line: action.row.line, code: action.row.code, name: materialName(action.material), from: action.material.cost, to: action.row.cost, percent: costChangePercent(action.material.cost, action.row.cost) }));
  const rises = costChanges.filter((change) => change.from != null && change.to > change.from).length;

  // Categories the file would add.
  const existing = await db.materialCategory.findMany({ where: { companyId, deletedAt: null }, select: { name: true, parent: { select: { name: true } } } });
  const known = new Set(existing.map((category) => lower(category.parent ? `${category.parent.name} › ${category.name}` : category.name)));
  const newCategories = [...new Set(input.rows.flatMap((row) => (row.category ? [categoryPath(row.category, row.subcategory)] : [])))].filter((path) => !known.has(lower(path)));

  // Brands the new materials would add.
  const brandNames = new Set((await db.materialBrand.findMany({ where: { companyId, deletedAt: null }, select: { name: true } })).map((brand) => lower(brand.name)));
  const newBrands = [...new Map(added.flatMap((action) => (action.row.brand && !brandNames.has(lower(action.row.brand)) ? [[lower(action.row.brand), capitalWords(action.row.brand)] as const] : []))).values()];

  return {
    rows: input.rows.length,
    skipped: input.skipped,
    added: added.length,
    linked: linked.length,
    costChanged: costChanges.length,
    rises,
    falls: costChanges.length - rises - costChanges.filter((change) => change.from == null).length,
    unchanged: prices.filter((action) => !action.costMoves && !action.priceMoves).length,
    /** This supplier's price changed, but the material is bought from someone else (or typed in). */
    otherPrices: prices.filter((action) => !action.costMoves && action.priceMoves).length,
    newCategories: newCategories.slice(0, 100),
    newCategoryCount: newCategories.length,
    newBrands: newBrands.slice(0, 100),
    newBrandCount: newBrands.length,
    samples: {
      added: added.slice(0, SAMPLE).map((action) => ({ line: action.row.line, code: action.row.code, name: action.row.description ?? action.row.code, brand: action.row.brand, category: categoryPath(action.row.category, action.row.subcategory) || null, cost: action.row.cost, unit: action.row.unit })),
      linked: linked.slice(0, SAMPLE).map((action) => ({ line: action.row.line, code: action.row.code, name: materialName(action.material), cost: action.row.cost })),
      // Biggest changes first, so a typo in the file stands out.
      costChanges: costChanges.sort((first, second) => Math.abs(second.percent ?? 0) - Math.abs(first.percent ?? 0)).slice(0, SAMPLE),
    },
  };
}

export type ImportPreview = Awaited<ReturnType<typeof previewImport>>;

const BATCH = 1000;
const chunks = <T,>(items: T[]) => Array.from({ length: Math.ceil(items.length / BATCH) }, (_, index) => items.slice(index * BATCH, (index + 1) * BATCH));

/**
 * Saves the import: new lines become materials (and their brands and
 * categories), every line keeps this supplier's price under its code, and
 * materials bought from this supplier take the new cost. Existing materials'
 * names and details are never changed; a category is filled in only where
 * there's none.
 */
export async function applyImport(ctx: RequestContext, input: ImportInput) {
  const companyId = requireCompany(ctx);
  const trade = input.trade ?? (await defaultTrade(ctx));
  const result = await db.$transaction(
    async (tx) => {
      // The supplier, with this file's columns remembered for next time.
      let supplierId = input.supplierId;
      if (supplierId) {
        await requireSupplier(tx, companyId, supplierId);
      } else {
        const name = capitalWords(input.supplierName ?? "");
        if (!name) throw badRequest("Give the supplier a name");
        const found = await tx.materialSupplier.findFirst({ where: { companyId, deletedAt: null, name: { equals: name, mode: "insensitive" } } });
        supplierId = found?.id ?? (await tx.materialSupplier.create({ data: { companyId, name } })).id;
      }
      await tx.materialSupplier.update({ where: { id: supplierId }, data: { mapping: input.mapping as Prisma.InputJsonValue, lastImportAt: new Date() } });

      const actions = await plan(tx, companyId, supplierId, input.rows);
      const now = new Date();
      const importId = randomUUID();

      // Categories and brands named in the file.
      const categoryIds = new Map<string, string>();
      const categoryFor = async (row: ImportRow) => (row.category ? categoryForPath(tx, companyId, row.category, row.subcategory, categoryIds) : null);
      const brands = new Map((await tx.materialBrand.findMany({ where: { companyId, deletedAt: null }, select: { id: true, name: true } })).map((brand) => [lower(brand.name), brand.id]));
      const brandFor = async (name: string | null) => {
        if (!name) return null;
        const found = brands.get(lower(name));
        if (found) return found;
        const made = await tx.materialBrand.create({ data: { companyId, name: capitalWords(name) }, select: { id: true } });
        brands.set(lower(name), made.id);
        return made.id;
      };

      // New materials.
      const added = actions.filter((action) => action.kind === "add");
      const newMaterials: Prisma.MaterialCreateManyInput[] = [];
      const newPrices: Prisma.MaterialSupplierPriceCreateManyInput[] = [];
      const history: Prisma.MaterialCostHistoryCreateManyInput[] = [];
      for (const { row } of added) {
        const id = randomUUID();
        newMaterials.push({
          id,
          companyId,
          name: row.description ?? row.code,
          brandId: await brandFor(row.brand),
          model: row.model,
          barcode: row.barcode,
          trade,
          categoryId: await categoryFor(row),
          cost: row.cost,
          unit: row.unit ?? "each",
          supplierId,
          costUpdatedAt: now,
        });
        newPrices.push({ companyId, supplierId, materialId: id, code: row.code, description: row.description, tradePrice: row.tradePrice, listPrice: row.listPrice, unit: row.unit });
        history.push({ companyId, materialId: id, supplierId, cost: row.cost, previous: null, source: "IMPORT", importId, userId: ctx.userId, at: now });
      }
      for (const batch of chunks(newMaterials)) await tx.material.createMany({ data: batch });

      // Links: an existing material gets this supplier's price.
      const linked = actions.filter((action) => action.kind === "link");
      for (const { row, material } of linked) newPrices.push({ companyId, supplierId, materialId: material.id, code: row.code, description: row.description, tradePrice: row.tradePrice, listPrice: row.listPrice, unit: row.unit });
      for (const batch of chunks(newPrices)) await tx.materialSupplierPrice.createMany({ data: batch });

      // Prices already kept: updated in place.
      const prices = actions.filter((action) => action.kind === "price");
      for (const batch of chunks(prices.filter((action) => action.priceMoves))) {
        await tx.$executeRaw`
          UPDATE "MaterialSupplierPrice" AS price
          SET "tradePrice" = changed."tradePrice", "listPrice" = changed."listPrice", "description" = COALESCE(changed."description", price."description"), "unit" = COALESCE(changed."unit", price."unit"), "updatedAt" = ${now}
          FROM UNNEST(${batch.map((action) => action.priceId)}::text[], ${batch.map((action) => action.row.tradePrice)}::numeric[], ${batch.map((action) => action.row.listPrice)}::numeric[], ${batch.map((action) => action.row.description)}::text[], ${batch.map((action) => action.row.unit)}::text[])
            AS changed("id", "tradePrice", "listPrice", "description", "unit")
          WHERE price."id" = changed."id" AND price."companyId" = ${companyId}`;
      }

      // Costs that move: materials bought from this supplier (or with no cost yet).
      const moving = [...linked, ...prices].filter((action) => action.costMoves);
      for (const batch of chunks(moving)) {
        await tx.$executeRaw`
          UPDATE "Material" AS material
          SET "cost" = changed."cost", "supplierId" = ${supplierId}, "costUpdatedAt" = ${now}, "updatedAt" = ${now}
          FROM UNNEST(${batch.map((action) => action.material.id)}::text[], ${batch.map((action) => action.row.cost)}::numeric[]) AS changed("id", "cost")
          WHERE material."id" = changed."id" AND material."companyId" = ${companyId}`;
      }
      for (const action of moving) history.push({ companyId, materialId: action.material.id, supplierId, cost: action.row.cost, previous: action.material.cost, source: "IMPORT", importId, userId: ctx.userId, at: now });
      for (const batch of chunks(history)) await tx.materialCostHistory.createMany({ data: batch });

      // A category from the file only where a matched material has none.
      let categorised = 0;
      for (const action of [...linked, ...prices]) {
        if (action.material.categoryId || !action.row.category) continue;
        await tx.material.update({ where: { id: action.material.id }, data: { categoryId: await categoryFor(action.row) } });
        categorised++;
      }

      const counts = {
        rows: input.rows.length + input.skipped,
        added: added.length,
        linked: linked.length,
        updated: moving.length,
        unchanged: prices.filter((action) => !action.costMoves && !action.priceMoves).length,
        skipped: input.skipped,
      };
      await tx.materialImport.create({ data: { id: importId, companyId, supplierId, fileName: input.fileName, userId: ctx.userId, ...counts } });
      const supplier = await tx.materialSupplier.findUniqueOrThrow({ where: { id: supplierId }, select: { name: true } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "MaterialSupplier", entityId: supplierId, action: "imported", diff: { name: supplier.name, fileName: input.fileName, ...counts, categorised, categoriesMade: categoryIds.size } });
      return { supplierId, supplier: supplier.name, ...counts, categorised, moved: moving.map((action) => action.material.id) };
    },
    { timeout: 300_000, maxWait: 20_000 },
  );
  await emitCostsChanged(companyId, ctx.userId, result.moved);
  const { moved, ...summary } = result;
  return { ...summary, costChanged: moved.length };
}
