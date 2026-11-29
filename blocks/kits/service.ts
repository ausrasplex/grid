// Kits (docs/kits-block.md). A Kit is the business's own (ctx.companyId):
// seeing Kits and adding them to quotes needs kits.view (and quotes.create
// to change the quote), changing them needs kits.manage, and costs, markups
// and margins only reach people with quotes.costs.view. Adding a Kit to a
// quote copies its lines on, priced from the price list that day; nothing
// done to the Kit later changes the quote.

import { randomUUID } from "node:crypto";
import { badRequest, conflict, forbidden, notFound, requireCompany, type KitSettingsInfo, type RequestContext } from "@grid/core";
import { audit, db, type Prisma } from "@grid/db";
import { appendQuoteLines, getQuote, priceItemsByIds, taxSettings, type NewQuoteLine, type PriceItemPrice } from "@grid/block-quotes";
import { marginLow, priceKit, type KitForPricing, type KitLineForPricing } from "./pricing";
import type { AddToQuoteInput, KitInput, KitSettingsInput } from "./validation";

const MOD = "kits";
const cents = (amount: Prisma.Decimal | number | null | undefined) => (amount == null ? null : Math.round(Number(amount) * 100));
const dollars = (amountCents: number | null) => (amountCents == null ? null : amountCents / 100);
const canSeeCosts = (ctx: RequestContext) => ctx.permissions.has("quotes.costs.view");

// ---------------------------------------------------------------------
// Settings › Kits
// ---------------------------------------------------------------------

async function settingsRow(companyId: string) {
  return db.kitSettings.findUnique({ where: { companyId } });
}

/** For the quotes Block (the kitSettings hook): how Kits show on the PDF and the margin to warn under. */
export async function kitSettingsInfo(companyId: string): Promise<KitSettingsInfo> {
  const row = await settingsRow(companyId);
  return {
    display: row?.display === "ALWAYS_LINE" ? "ALWAYS_LINE" : "PER_KIT",
    marginTargetPct: row?.marginTargetPct == null ? null : Number(row.marginTargetPct),
    estimatesOn: row?.estimatesOn ?? true,
    estimateRangePct: row?.estimateRangePct == null ? null : Number(row.estimateRangePct),
  };
}

export async function getSettings(ctx: RequestContext) {
  const info = await kitSettingsInfo(requireCompany(ctx));
  return { ...info, marginTargetPct: canSeeCosts(ctx) ? info.marginTargetPct : null };
}

export async function updateSettings(ctx: RequestContext, input: KitSettingsInput) {
  const companyId = requireCompany(ctx);
  // The margin target is about costs: people who can't see them keep what's there.
  const current = canSeeCosts(ctx) ? null : await settingsRow(companyId);
  const data = canSeeCosts(ctx) ? input : { ...input, marginTargetPct: current?.marginTargetPct == null ? null : Number(current.marginTargetPct) };
  await db.$transaction(async (tx) => {
    await tx.kitSettings.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "KitSettings", entityId: companyId, action: "updated", diff: data });
  });
  return getSettings(ctx);
}

// ---------------------------------------------------------------------
// The list and one Kit
// ---------------------------------------------------------------------

const kitInclude = { lines: { orderBy: { sort: "asc" } } } satisfies Prisma.KitInclude;
type KitRecord = Prisma.KitGetPayload<{ include: typeof kitInclude }>;

const forPricing = (kit: KitRecord): KitForPricing => ({
  pricing: kit.pricing === "FIXED" ? "FIXED" : "ADD_UP",
  fixedSellCents: cents(kit.fixedSell),
  markupPct: kit.markupPct == null ? null : Number(kit.markupPct),
});

const linesForPricing = (kit: KitRecord): (KitLineForPricing & { id: string })[] =>
  kit.lines.map((line) => ({
    id: line.id,
    kind: line.kind as KitLineForPricing["kind"],
    priceItemId: line.priceItemId,
    description: line.description,
    qty: Number(line.qty),
    unit: line.unit,
    sellCents: cents(line.sell),
    costCents: cents(line.cost),
    customRate: line.customRate,
    markupPct: line.markupPct == null ? null : Number(line.markupPct),
    optional: line.optional,
    wholeUnits: line.wholeUnits,
  }));

async function itemsFor(companyId: string, kits: KitRecord[]) {
  return priceItemsByIds(
    companyId,
    kits.flatMap((kit) => kit.lines.flatMap((line) => (line.priceItemId ? [line.priceItemId] : []))),
  );
}

/** One Kit as the screens see it: its lines with their prices, and the price of one. */
function kitView(ctx: RequestContext, kit: KitRecord, items: Map<string, PriceItemPrice>, marginTargetPct: number | null) {
  const showCost = canSeeCosts(ctx);
  const lines = linesForPricing(kit);
  const price = priceKit(forPricing(kit), lines, items);
  const priced = new Map(price.lines.map((line) => [line.line.id, line]));
  const every = priceKit(forPricing(kit), lines, items, { chosenOptional: new Set(lines.map((_line, index) => index)) });
  const pricedAll = new Map(every.lines.map((line) => [line.line.id, line]));
  return {
    id: kit.id,
    name: kit.name,
    description: kit.description,
    category: kit.category,
    pricing: kit.pricing as "ADD_UP" | "FIXED",
    fixedSell: kit.fixedSell == null ? null : Number(kit.fixedSell),
    markupPct: showCost && kit.markupPct != null ? Number(kit.markupPct) : null,
    display: kit.display as "LINE" | "ITEMISED",
    timesUsed: kit.timesUsed,
    lastUsedAt: kit.lastUsedAt,
    updatedAt: kit.updatedAt,
    lines: kit.lines.map((line) => {
      const item = line.priceItemId ? items.get(line.priceItemId) : undefined;
      const result = priced.get(line.id) ?? pricedAll.get(line.id);
      return {
        id: line.id,
        kind: line.kind as "LABOUR" | "MATERIAL" | "OTHER",
        priceItemId: line.priceItemId,
        itemName: item?.name ?? null,
        itemRemoved: !!line.priceItemId && (!item || item.removed),
        description: line.description,
        qty: Number(line.qty),
        unit: line.unit,
        sell: line.sell == null ? null : Number(line.sell),
        cost: showCost && line.cost != null ? Number(line.cost) : null,
        customRate: line.customRate,
        markupPct: showCost && line.markupPct != null ? Number(line.markupPct) : null,
        optional: line.optional,
        wholeUnits: line.wholeUnits,
        /** Price per unit and for one Kit, ex tax. */
        unitSell: dollars(result?.unitSellCents ?? 0),
        amount: dollars(result?.sellCents ?? 0),
      };
    }),
    /** One of the Kit (optional lines left out), ex tax. */
    sell: dollars(price.sellCents),
    cost: showCost ? dollars(price.costCents) : null,
    marginPct: showCost ? price.marginPct : null,
    marginLow: showCost && marginLow(price.marginPct, marginTargetPct),
    /** Lines whose price list item is gone (or missing): they price at $0. */
    missing: price.missing + every.lines.filter((line) => line.line.optional && line.missingItem).length,
  };
}

export type KitView = ReturnType<typeof kitView>;

async function ownKit(companyId: string, id: string) {
  const kit = /^[0-9a-f-]{36}$/.test(id) ? await db.kit.findFirst({ where: { id, companyId, deletedAt: null }, include: kitInclude }) : null;
  if (!kit) throw notFound("That Kit isn't on the list any more");
  return kit;
}

export async function listKits(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const kits = await db.kit.findMany({ where: { companyId, deletedAt: null }, include: kitInclude, orderBy: [{ timesUsed: "desc" }, { name: "asc" }] });
  const [items, settings] = await Promise.all([itemsFor(companyId, kits), kitSettingsInfo(companyId)]);
  return kits.map((kit) => kitView(ctx, kit, items, settings.marginTargetPct));
}

export async function getKit(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const kit = await ownKit(companyId, id);
  const [items, settings] = await Promise.all([itemsFor(companyId, [kit]), kitSettingsInfo(companyId)]);
  return kitView(ctx, kit, items, settings.marginTargetPct);
}

/** Makes or changes a Kit. Without quotes.costs.view, costs and markups already there are kept. */
export async function saveKit(ctx: RequestContext, id: string | null, input: KitInput) {
  const companyId = requireCompany(ctx);
  const showCost = canSeeCosts(ctx);
  const items = await priceItemsByIds(companyId, input.lines.flatMap((line) => (line.priceItemId ? [line.priceItemId] : [])));
  input.lines.forEach((line, index) => {
    if (!line.priceItemId) return;
    const item = items.get(line.priceItemId);
    if (!item || item.removed) throw badRequest(`Line ${index + 1}: pick an item that's on the price list`);
    if (line.kind !== "OTHER" && item.kind !== line.kind) throw badRequest(`Line ${index + 1}: that item is ${item.kind === "LABOUR" ? "labour" : "a material"}`);
  });
  const savedId = await db.$transaction(async (tx) => {
    const existing = id ? await tx.kit.findFirst({ where: { id, companyId, deletedAt: null }, include: kitInclude }) : null;
    if (id && !existing) throw notFound("That Kit isn't on the list any more");
    // Kept as they were for people who can't see costs (their form doesn't have them).
    const oldLine = new Map((existing?.lines ?? []).map((line) => [`${line.kind}|${line.priceItemId ?? line.description}`, line]));
    const fields = {
      name: input.name,
      description: input.description,
      category: input.category,
      pricing: input.pricing,
      fixedSell: input.pricing === "FIXED" ? input.fixedSell : null,
      markupPct: showCost ? input.markupPct : (existing?.markupPct ?? null),
      display: input.display,
    };
    const kit = existing ? await tx.kit.update({ where: { id: existing.id }, data: fields }) : await tx.kit.create({ data: { ...fields, companyId, createdById: ctx.userId } });
    await tx.kitLine.deleteMany({ where: { kitId: kit.id } });
    await tx.kitLine.createMany({
      data: input.lines.map((line, index) => {
        const before = oldLine.get(`${line.kind}|${line.priceItemId ?? line.description}`);
        return {
          kitId: kit.id,
          sort: index,
          kind: line.kind,
          priceItemId: line.kind === "OTHER" ? null : line.priceItemId,
          description: line.description,
          qty: line.qty,
          unit: line.unit,
          sell: line.kind === "OTHER" || line.customRate ? (line.sell ?? 0) : null,
          cost: line.kind === "OTHER" ? (showCost ? line.cost : (before?.cost ?? null)) : null,
          customRate: line.kind === "LABOUR" && line.customRate,
          markupPct: line.kind !== "MATERIAL" ? null : showCost ? line.markupPct : (before?.markupPct ?? null),
          optional: line.optional,
          wholeUnits: line.kind === "MATERIAL" && line.wholeUnits,
        };
      }),
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Kit", entityId: kit.id, action: existing ? "updated" : "created", diff: { name: kit.name, lines: input.lines.length } });
    return kit.id;
  });
  return getKit(ctx, savedId);
}

export async function duplicateKit(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const kit = await ownKit(companyId, id);
  const copyId = await db.$transaction(async (tx) => {
    const copy = await tx.kit.create({
      data: {
        companyId,
        name: `${kit.name} (copy)`,
        description: kit.description,
        category: kit.category,
        pricing: kit.pricing,
        fixedSell: kit.fixedSell,
        markupPct: kit.markupPct,
        display: kit.display,
        createdById: ctx.userId,
        lines: { create: kit.lines.map(({ id: _id, kitId: _kitId, ...line }) => line) },
      },
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Kit", entityId: copy.id, action: "duplicated", diff: { from: kit.name } });
    return copy.id;
  });
  return getKit(ctx, copyId);
}

/** Takes it off the list. Quotes that used it keep their lines. */
export async function deleteKit(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const kit = await ownKit(companyId, id);
  await db.$transaction(async (tx) => {
    await tx.kit.update({ where: { id: kit.id }, data: { deletedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Kit", entityId: kit.id, action: "deleted", diff: { name: kit.name } });
  });
  return { ok: true };
}

// ---------------------------------------------------------------------
// Adding a Kit to a quote
// ---------------------------------------------------------------------

/**
 * Adds `qty` of a Kit to a draft quote: its lines, multiplied, priced from
 * the price list today (and the Kit's or line's markup), with the chosen
 * optional lines and labour rate. Prices are converted when the quote is
 * typed incl. tax. The lines then belong to the quote.
 */
export async function addToQuote(ctx: RequestContext, kitId: string, input: AddToQuoteInput) {
  const companyId = requireCompany(ctx);
  if (!ctx.permissions.has("quotes.create")) throw forbidden("You can't change quotes");
  const kit = await ownKit(companyId, kitId);
  const quote = await getQuote(ctx, input.quoteId);
  if (quote.status !== "DRAFT") throw conflict("This quote has been sent. Tap Edit to make a new revision.");
  const settings = await taxSettings(companyId);

  // The labour rate chosen when adding: a named rate, or a typed one.
  let lines = linesForPricing(kit);
  const labourItemId = input.labour && "priceItemId" in input.labour ? input.labour.priceItemId : null;
  const customRateTyped = input.labour && "customRate" in input.labour ? input.labour.customRate : null;
  if (labourItemId) lines = lines.map((line) => (line.kind === "LABOUR" ? { ...line, priceItemId: labourItemId, customRate: false } : line));

  const items = await priceItemsByIds(companyId, [...lines.flatMap((line) => (line.priceItemId ? [line.priceItemId] : [])), ...(labourItemId ? [labourItemId] : [])]);
  if (labourItemId && items.get(labourItemId)?.kind !== "LABOUR") throw badRequest("Pick a labour rate from the price list");
  const chosen = new Set(lines.flatMap((line, index) => (line.optional && input.optionalLineIds.includes(line.id) ? [index] : [])));
  const price = priceKit(forPricing(kit), lines, items, { kitQty: input.qty, chosenOptional: chosen });
  if (price.missing) throw badRequest(`${price.missing === 1 ? "A line" : `${price.missing} lines`} in this Kit ${price.missing === 1 ? "has" : "have"} no price list item. Fix the Kit in Settings › Kits first.`);

  const rateOf = (taxCodeId: string | null) => settings.codes.find((code) => code.id === taxCodeId)?.rate ?? 0;
  const group = randomUUID();
  const newLines: NewQuoteLine[] = price.lines.map(({ line, qty, unitSellCents, unitCostCents, markupPct }) => {
    const item = line.priceItemId ? items.get(line.priceItemId) : undefined;
    const taxCodeId = item?.taxCodeId ?? settings.defaultTaxCodeId;
    const typed = line.kind === "LABOUR" && customRateTyped != null;
    // Kit prices are ex tax; the quote may be typed incl. A rate typed while adding is already as the quote is.
    const unitSell = typed ? Math.round(customRateTyped * 100) : quote.pricesIncludeTax ? Math.round(unitSellCents * (1 + rateOf(taxCodeId))) : unitSellCents;
    return {
      section: input.section ?? null,
      priceItemId: line.kind === "OTHER" ? null : line.priceItemId,
      kind: line.kind === "OTHER" ? null : line.kind,
      description: line.description || item?.name || "Line",
      qty,
      unit: line.unit || item?.unit || "each",
      cost: unitCostCents == null ? null : unitCostCents / 100,
      sell: unitSell / 100,
      taxCodeId,
      optional: false,
      takeoffKey: null,
      markupPct: markupPct,
      markupFrom: markupPct == null ? null : line.markupPct != null ? "LINE" : "KIT",
      customRate: line.kind === "LABOUR" && (typed || line.customRate),
      kitGroup: group,
      kitId: kit.id,
      kitName: kit.name,
      kitDetail: kit.description,
      kitQty: input.qty,
      kitDisplay: input.display ?? (kit.display === "ITEMISED" ? "ITEMISED" : "LINE"),
      kitFixed: kit.pricing === "FIXED" && kit.fixedSell != null,
    };
  });
  await appendQuoteLines(ctx, quote.id, newLines, { kitName: kit.name, qty: input.qty });
  await db.kit.update({ where: { id: kit.id }, data: { timesUsed: { increment: 1 }, lastUsedAt: new Date() } });
  return { added: newLines.length };
}
