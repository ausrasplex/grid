// "Costs have changed" / "Markups have changed" on a draft quote (Materials
// part 5 step 5, docs/materials-block.md §8). A draft keeps the costs and
// markups it was priced with; when a material's cost has moved since its line
// was added (a supplier's price list, Buy from, typed in Materials), or the
// job's, client's, category or business markups or their order have changed
// since the quote kept them, the quote offers the update. Nothing changes by
// itself, and sent quotes never change. Only for people who see costs.
import { createHash } from "node:crypto";
import { badRequest, conflict, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Prisma } from "@grid/db";
import { markupLabel, readMarkupContext, type MarkupContext } from "@grid/block-materials/markups";
import { markupContextFor } from "./markups";
import { calculate } from "./money";
import { getQuote, linesForMaths, mathSettings, taxSettings } from "./service";

const MOD = "quotes";
const money = (value: Prisma.Decimal | number | null) => (value == null ? null : Math.round(Number(value) * 100));

/** The parts of the kept markups that change prices (not whose client or job they were worked out for). */
const pricingPart = (context: MarkupContext | null) =>
  context ? { order: context.order, job: context.job, client: context.client, business: context.business, categories: context.categories } : null;

async function draftWithLines(companyId: string, id: string) {
  const quote = await db.quote.findFirst({ where: { id, companyId, deletedAt: null }, include: { lines: { orderBy: { sort: "asc" } } } });
  if (!quote) throw badRequest("Quote not found");
  return quote;
}

export interface QuoteChanges {
  /** Show the note (there's something, and it wasn't kept as it is). */
  show: boolean;
  /** Material lines whose material costs something different now. Keyed by the line's place on the quote. */
  costs: { line: number; description: string; oldCostCents: number; newCostCents: number; oldPriceCents: number; newPriceCents: number }[];
  /** The markups changed, and the lines it would re-price. */
  markups: { lines: { line: number; description: string; oldLabel: string | null; newLabel: string | null; oldPriceCents: number; newPriceCents: number }[] } | null;
  /** What's there now, for Keep as is. */
  fingerprint: string | null;
}

const NOTHING: QuoteChanges = { show: false, costs: [], markups: null, fingerprint: null };

export async function quoteChanges(ctx: RequestContext, id: string): Promise<QuoteChanges> {
  const companyId = requireCompany(ctx);
  if (!ctx.permissions.has("quotes.costs.view")) return NOTHING;
  const quote = await draftWithLines(companyId, id);
  if (quote.status !== "DRAFT" || quote.uploadedFileId) return NOTHING;
  const settings = await taxSettings(companyId);
  const materialIds = [...new Set(quote.lines.flatMap((line) => (line.materialId ? [line.materialId] : [])))];
  const [materials, freshContext] = await Promise.all([
    materialIds.length ? db.material.findMany({ where: { companyId, id: { in: materialIds }, deletedAt: null }, select: { id: true, cost: true } }) : [],
    markupContextFor(db, companyId, quote.clientId, quote.projectId),
  ]);
  const costNow = new Map(materials.map((material) => [material.id, money(material.cost)]));
  const keptContext = readMarkupContext(quote.markupContext);
  const lines = linesForMaths(quote.lines);
  const before = calculate(lines, mathSettings(quote, settings));

  // Costs: each material line whose material's cost is different now (the line's markup stays).
  const costs: QuoteChanges["costs"] = [];
  const withNewCosts = quote.lines.map((line, index) => {
    const now = line.materialId ? costNow.get(line.materialId) : undefined;
    const was = money(line.cost);
    if (now == null || was == null || now === was || line.kitFixed) return lines[index]!;
    return { ...lines[index]!, unitCostCents: now };
  });
  const afterCosts = calculate(withNewCosts, mathSettings(quote, settings));
  quote.lines.forEach((line, index) => {
    const now = line.materialId ? costNow.get(line.materialId) : undefined;
    const was = money(line.cost);
    if (now == null || was == null || now === was || line.kitFixed) return;
    costs.push({ line: line.sort, description: line.description, oldCostCents: was, newCostCents: now, oldPriceCents: before.lines[index]!.unitCents, newPriceCents: afterCosts.lines[index]!.unitCents });
  });

  // Markups: only when they'd price something differently.
  let markups: QuoteChanges["markups"] = null;
  if (keptContext && JSON.stringify(pricingPart(keptContext)) !== JSON.stringify(pricingPart(freshContext))) {
    const withNewMarkups = calculate(lines, { ...mathSettings(quote, settings), markupContext: freshContext });
    const label = (choice: (typeof before.lines)[number]["markup"], context: MarkupContext, categoryId: string | null) =>
      choice ? markupLabel(choice, { clientName: context.clientName, categoryName: categoryId ? context.categories[categoryId]?.name : null }) : null;
    const changed = quote.lines.flatMap((line, index) => {
      const old = before.lines[index]!;
      const fresh = withNewMarkups.lines[index]!;
      if (old.unitCents === fresh.unitCents) return [];
      return [{ line: line.sort, description: line.description, oldLabel: label(old.markup, keptContext, line.categoryId), newLabel: label(fresh.markup, freshContext, line.categoryId), oldPriceCents: old.unitCents, newPriceCents: fresh.unitCents }];
    });
    if (changed.length) markups = { lines: changed };
  }

  if (!costs.length && !markups) return NOTHING;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ costs: costs.map((entry) => [entry.line, entry.newCostCents]), markups: markups ? pricingPart(freshContext) : null }))
    .digest("hex")
    .slice(0, 32);
  return { show: quote.changesKept !== fingerprint, costs, markups, fingerprint };
}

/**
 * Update: the ticked lines take their material's cost now, and (if ticked)
 * the quote takes the markups as they are now. Written to Activity.
 */
export async function applyQuoteChanges(ctx: RequestContext, id: string, input: { lines: number[]; markups: boolean }) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const quote = await tx.quote.findFirst({ where: { id, companyId, deletedAt: null }, include: { lines: true } });
    if (!quote) throw badRequest("Quote not found");
    if (quote.status !== "DRAFT") throw conflict("This quote has been sent. Tap Edit to make a new revision.");
    const wanted = new Set(input.lines);
    const ticked = quote.lines.filter((line) => wanted.has(line.sort) && line.materialId);
    const materials = ticked.length ? await tx.material.findMany({ where: { companyId, id: { in: ticked.map((line) => line.materialId!) } }, select: { id: true, cost: true } }) : [];
    const costOf = new Map(materials.map((material) => [material.id, material.cost]));
    let updated = 0;
    for (const line of ticked) {
      const cost = costOf.get(line.materialId!);
      if (cost == null) continue;
      await tx.quoteLine.update({ where: { id: line.id }, data: { cost } });
      updated += 1;
    }
    if (input.markups) {
      const context = await markupContextFor(tx, companyId, quote.clientId, quote.projectId);
      await tx.quote.update({ where: { id }, data: { markupContext: context as unknown as Prisma.InputJsonValue } });
    }
    await tx.quote.update({ where: { id }, data: { changesKept: null } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      entityType: "Quote",
      entityId: id,
      action: "prices_updated",
      diff: { number: quote.number, costsUpdatedOn: updated, markupsUpdated: input.markups },
    });
  });
  return getQuote(ctx, id);
}

/** Keep as is: hide the note until something changes again. */
export async function keepQuoteChanges(ctx: RequestContext, id: string, fingerprint: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const quote = await tx.quote.findFirst({ where: { id, companyId, deletedAt: null }, select: { id: true, number: true, status: true } });
    if (!quote) throw badRequest("Quote not found");
    if (quote.status !== "DRAFT") throw conflict("This quote has been sent.");
    await tx.quote.update({ where: { id }, data: { changesKept: fingerprint } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Quote", entityId: id, action: "prices_kept", diff: { number: quote.number } });
  });
  return { ok: true };
}
