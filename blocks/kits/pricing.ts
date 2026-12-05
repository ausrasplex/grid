// Kit maths (docs/kits-block.md): what one Kit costs and sells for, and the
// lines it puts on a quote for a quantity. No imports beyond types, so it's
// unit-tested directly and runs the same in the browser for live prices.
// Money is whole cents, ex tax (the price list is always ex tax).

export type KitLineKind = "LABOUR" | "MATERIAL" | "OTHER";

export interface KitForPricing {
  pricing: "ADD_UP" | "FIXED";
  /** Fixed price for one of the Kit, ex tax. */
  fixedSellCents: number | null;
  /** Markup % for all its materials (null: each material's own price list price). */
  markupPct: number | null;
}

export interface KitLineForPricing {
  id?: string;
  kind: KitLineKind;
  priceItemId: string | null;
  /** A material line picked from Materials (Materials part 5): priced from the material, keyed by materialKey(). */
  materialId?: string | null;
  description: string;
  /** How many for one of the Kit. */
  qty: number;
  unit: string;
  /** Other lines' price, or a labour line's custom rate, per unit. */
  sellCents: number | null;
  /** Other lines' own cost per unit. */
  costCents: number | null;
  customRate: boolean;
  /** This material's own markup %, over the Kit's. */
  markupPct: number | null;
  optional: boolean;
  wholeUnits: boolean;
}

/** What Kits need of a price list item. */
export interface ItemPrice {
  name: string;
  unit: string;
  costCents: number | null;
  sellCents: number;
  removed: boolean;
}

export interface PricedLine<T extends KitLineForPricing = KitLineForPricing> {
  line: T;
  /** Quantity on the quote: per one × how many, rounded up for whole units. */
  qty: number;
  unitSellCents: number;
  unitCostCents: number | null;
  sellCents: number;
  costCents: number | null;
  /** The markup that priced it (line's, then the Kit's), when one did. */
  markupPct: number | null;
  /** Its price list item is gone (or was never picked): priced at $0 until it's swapped. */
  missingItem: boolean;
  /** Has a cost, so the markup could price it. */
  hasCost: boolean;
}

export interface KitPrice<T extends KitLineForPricing = KitLineForPricing> {
  lines: PricedLine<T>[];
  sellCents: number;
  costCents: number;
  /** Every line has a cost. */
  allCosted: boolean;
  /** (sell − cost) ÷ sell, as a %; null when it can't be worked out. */
  marginPct: number | null;
  /** Lines with no price list item to price them. */
  missing: number;
}

/** Quantities to 3 decimal places, so 0.1 × 3 doesn't drift. */
const roundQty = (quantity: number) => Math.round(quantity * 1000) / 1000;
const amount = (quantity: number, unitCents: number) => Math.round((Math.round(quantity * 1000) * unitCents) / 1000);

/** How many of a line go on the quote for `kitQty` Kits: whole units round up (0.3 of a roll → 1 roll). */
export function lineQty(perOne: number, kitQty: number, wholeUnits: boolean): number {
  const raw = roundQty(perOne * kitQty);
  // A hair over a whole number from rounding still counts as that number.
  return wholeUnits ? Math.ceil(raw - 1e-9) : raw;
}

/** How a material sits beside price list items in the price map ("material:<id>"). */
export const kitMaterialKey = (materialId: string) => `material:${materialId}`;

/** The price list item or material that prices a line. */
export function itemFor<T extends ItemPrice>(line: Pick<KitLineForPricing, "priceItemId" | "materialId">, items: Map<string, T>): T | undefined {
  if (line.materialId) return items.get(kitMaterialKey(line.materialId));
  return line.priceItemId ? items.get(line.priceItemId) : undefined;
}

/** A line's price and cost per unit, before any fixed Kit price. */
function unitPrice(kit: KitForPricing, line: KitLineForPricing, item: ItemPrice | undefined) {
  if (line.kind === "OTHER") return { sell: line.sellCents ?? 0, cost: line.costCents, markupPct: null, missing: false };
  if (line.kind === "LABOUR" && line.customRate) return { sell: line.sellCents ?? 0, cost: item && !item.removed ? item.costCents : line.costCents, markupPct: null, missing: false };
  if (!item || item.removed) return { sell: 0, cost: null, markupPct: null, missing: true };
  if (line.kind === "MATERIAL") {
    const markup = line.markupPct ?? kit.markupPct;
    if (markup != null && item.costCents != null) return { sell: Math.round(item.costCents * (1 + markup / 100)), cost: item.costCents, markupPct: markup, missing: false };
  }
  return { sell: item.sellCents, cost: item.costCents, markupPct: null, missing: false };
}

/**
 * Prices `kitQty` of a Kit with the chosen optional lines (by index into
 * `lines`). Adds up its lines, or spreads its fixed price over them in
 * proportion to what they'd add up to (to the cent, give or take rounding a
 * unit price over a quantity).
 */
export function priceKit<T extends KitLineForPricing>(
  kit: KitForPricing,
  lines: T[],
  items: Map<string, ItemPrice>,
  options: { kitQty?: number; chosenOptional?: Set<number> } = {},
): KitPrice<T> {
  const kitQty = options.kitQty ?? 1;
  const used = lines.flatMap((line, index) => (!line.optional || options.chosenOptional?.has(index) ? [line] : []));
  let priced: PricedLine<T>[] = used.map((line) => {
    const price = unitPrice(kit, line, itemFor(line, items));
    const qty = lineQty(line.qty, kitQty, line.wholeUnits);
    return {
      line,
      qty,
      unitSellCents: price.sell,
      unitCostCents: price.cost,
      sellCents: amount(qty, price.sell),
      costCents: price.cost == null ? null : amount(qty, price.cost),
      markupPct: price.markupPct,
      missingItem: price.missing,
      hasCost: price.cost != null,
    };
  });

  if (kit.pricing === "FIXED" && kit.fixedSellCents != null) {
    const shares = spread(
      priced.map((line) => line.sellCents),
      Math.round(kit.fixedSellCents * kitQty),
    );
    priced = priced.map((line, index) => {
      const unit = line.qty > 0 ? Math.round(shares[index]! / line.qty) : 0;
      return { ...line, unitSellCents: unit, sellCents: amount(line.qty, unit), markupPct: null };
    });
  }

  const sellCents = priced.reduce((total, line) => total + line.sellCents, 0);
  const costCents = priced.reduce((total, line) => total + (line.costCents ?? 0), 0);
  const allCosted = priced.length > 0 && priced.every((line) => line.costCents != null);
  return {
    lines: priced,
    sellCents,
    costCents,
    allCosted,
    marginPct: allCosted && sellCents > 0 ? Math.round(((sellCents - costCents) / sellCents) * 1000) / 10 : null,
    missing: priced.filter((line) => line.missingItem).length,
  };
}

/**
 * Shares a total out in proportion to `weights` (equally when they're all
 * $0); the last one takes the rounding, so they add up to it exactly.
 */
export function spread(weights: number[], totalCents: number): number[] {
  if (!weights.length) return [];
  const sum = weights.reduce((total, value) => total + value, 0);
  const out = weights.map((value) => Math.round((sum > 0 ? value / sum : 1 / weights.length) * totalCents));
  out[out.length - 1]! += totalCents - out.reduce((total, value) => total + value, 0);
  return out;
}

/** The margin is under the business's target (Settings › Kits). */
export const marginLow = (marginPct: number | null, targetPct: number | null) => marginPct != null && targetPct != null && marginPct < targetPct;
