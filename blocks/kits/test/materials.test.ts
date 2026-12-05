import { test } from "node:test";
import assert from "node:assert/strict";
import { itemFor, kitMaterialKey, priceKit, type ItemPrice, type KitLineForPricing } from "../pricing.ts";

// A downlight Kit: one downlight from Materials ($20 cost, priced $25 before the quote's markups) and half an hour of labour.
const items = new Map<string, ItemPrice>([
  [kitMaterialKey("downlight"), { name: "LED downlight", unit: "each", costCents: 2000, sellCents: 2500, removed: false }],
  ["labour", { name: "Standard", unit: "hr", costCents: null, sellCents: 11000, removed: false }],
]);
const line = (changes: Partial<KitLineForPricing>): KitLineForPricing => ({
  kind: "MATERIAL",
  priceItemId: null,
  materialId: null,
  description: "",
  qty: 1,
  unit: "each",
  sellCents: null,
  costCents: null,
  customRate: false,
  markupPct: null,
  optional: false,
  wholeUnits: false,
  ...changes,
});
const kit = { pricing: "ADD_UP" as const, fixedSellCents: null, markupPct: null };

test("a material line from Materials is priced from the material", () => {
  const price = priceKit(kit, [line({ materialId: "downlight" }), line({ kind: "LABOUR", priceItemId: "labour", qty: 0.5, unit: "hr" })], items);
  assert.equal(price.lines[0]!.unitSellCents, 2500);
  assert.equal(price.lines[0]!.unitCostCents, 2000);
  assert.equal(price.sellCents, 2500 + 5500);
  assert.equal(price.missing, 0);
});

test("the Kit's and the line's markup price it from cost", () => {
  assert.equal(priceKit({ ...kit, markupPct: 40 }, [line({ materialId: "downlight" })], items).lines[0]!.unitSellCents, 2800);
  assert.equal(priceKit({ ...kit, markupPct: 40 }, [line({ materialId: "downlight", markupPct: 10 })], items).lines[0]!.unitSellCents, 2200);
});

test("a removed or unknown material is missing (priced $0 until swapped)", () => {
  const removed = new Map(items);
  removed.set(kitMaterialKey("downlight"), { ...items.get(kitMaterialKey("downlight"))!, removed: true });
  assert.equal(priceKit(kit, [line({ materialId: "downlight" })], removed).missing, 1);
  assert.equal(priceKit(kit, [line({ materialId: "gone" })], items).missing, 1);
});

test("a material id wins over an old price list item on the same line", () => {
  assert.equal(itemFor({ materialId: "downlight", priceItemId: "labour" }, items)?.name, "LED downlight");
  assert.equal(itemFor({ materialId: null, priceItemId: "labour" }, items)?.name, "Standard");
});
