import { test } from "node:test";
import assert from "node:assert/strict";
import { lineQty, marginLow, priceKit, spread, type ItemPrice, type KitLineForPricing } from "../pricing.ts";

const items = new Map<string, ItemPrice>([
  ["standard", { name: "Standard", unit: "hr", costCents: 4500, sellCents: 9500, removed: false }],
  ["after-hours", { name: "After hours", unit: "hr", costCents: 6000, sellCents: 14000, removed: false }],
  ["downlight", { name: "LED downlight", unit: "each", costCents: 1800, sellCents: 3200, removed: false }],
  ["connector", { name: "Plug-in connector", unit: "each", costCents: 300, sellCents: 600, removed: false }],
  ["cable", { name: "TPS 2.5 100 m", unit: "roll", costCents: 15000, sellCents: 21000, removed: false }],
  ["gone", { name: "Old downlight", unit: "each", costCents: 1000, sellCents: 2000, removed: true }],
]);

const kitLine = (overrides: Partial<KitLineForPricing>): KitLineForPricing => ({
  kind: "MATERIAL",
  priceItemId: null,
  description: "",
  qty: 1,
  unit: "each",
  sellCents: null,
  costCents: null,
  customRate: false,
  markupPct: null,
  optional: false,
  wholeUnits: false,
  ...overrides,
});

const downlight = [
  kitLine({ kind: "LABOUR", priceItemId: "standard", qty: 0.4, unit: "hr" }),
  kitLine({ priceItemId: "downlight" }),
  kitLine({ priceItemId: "connector" }),
  kitLine({ kind: "OTHER", description: "Disposal", sellCents: 500, costCents: 0 }),
];
const addsUp = { pricing: "ADD_UP" as const, fixedSellCents: null, markupPct: null };

test("a Kit adds up from the price list, labour and other items", () => {
  const price = priceKit(addsUp, downlight, items);
  // 0.4 × 95 + 32 + 6 + 5
  assert.equal(price.sellCents, 3800 + 3200 + 600 + 500);
  assert.equal(price.costCents, 1800 + 1800 + 300 + 0);
  assert.equal(price.allCosted, true);
  assert.equal(price.marginPct, Math.round(((8100 - 3900) / 8100) * 1000) / 10);
});

test("six of a Kit multiplies every line", () => {
  const price = priceKit(addsUp, downlight, items, { kitQty: 6 });
  assert.deepEqual(price.lines.map((line) => line.qty), [2.4, 6, 6, 6]);
  assert.equal(price.sellCents, 8100 * 6);
});

test("the Kit's markup prices its materials from cost; a line's own markup wins", () => {
  const price = priceKit({ ...addsUp, markupPct: 50 }, [kitLine({ priceItemId: "downlight" }), kitLine({ priceItemId: "connector", markupPct: 100 })], items);
  assert.deepEqual(price.lines.map((line) => line.unitSellCents), [2700, 600]);
  assert.deepEqual(price.lines.map((line) => line.markupPct), [50, 100]);
});

test("a custom labour rate is used instead of the named rate", () => {
  const price = priceKit(addsUp, [kitLine({ kind: "LABOUR", priceItemId: "standard", qty: 2, customRate: true, sellCents: 11000 })], items);
  assert.equal(price.lines[0]!.unitSellCents, 11000);
});

test("optional lines only count when they're chosen", () => {
  const lines = [...downlight, kitLine({ kind: "OTHER", description: "Ceiling patch", sellCents: 4000, optional: true })];
  assert.equal(priceKit(addsUp, lines, items).lines.length, 4);
  assert.equal(priceKit(addsUp, lines, items, { chosenOptional: new Set([4]) }).sellCents, 8100 + 4000);
});

test("whole units round up after multiplying", () => {
  assert.equal(lineQty(0.05, 6, true), 1);
  assert.equal(lineQty(0.05, 6, false), 0.3);
  assert.equal(lineQty(0.5, 4, true), 2);
  const price = priceKit(addsUp, [kitLine({ priceItemId: "cable", qty: 0.05, unit: "roll", wholeUnits: true })], items, { kitQty: 6 });
  assert.equal(price.lines[0]!.qty, 1);
  assert.equal(price.sellCents, 21000);
});

test("a removed price list item is flagged and priced at $0", () => {
  const price = priceKit(addsUp, [kitLine({ priceItemId: "gone" })], items);
  assert.equal(price.missing, 1);
  assert.equal(price.sellCents, 0);
});

test("a fixed-price Kit spreads its price over its lines and ignores markup", () => {
  const price = priceKit({ pricing: "FIXED", fixedSellCents: 9000, markupPct: 40 }, downlight, items, { kitQty: 6 });
  assert.equal(price.sellCents, 54000);
  assert.ok(price.lines.every((line) => line.markupPct === null));
  // Cost and margin still show.
  assert.equal(price.costCents, 3900 * 6);
});

test("spread adds up exactly and shares $0 lines equally", () => {
  assert.deepEqual(spread([100, 200, 300], 1000), [167, 333, 500]);
  assert.equal(spread([1, 1, 1], 1000).reduce((total, value) => total + value, 0), 1000);
  assert.deepEqual(spread([0, 0], 1001), [501, 500]);
});

test("margin low compares with the target", () => {
  assert.equal(marginLow(18, 25), true);
  assert.equal(marginLow(30, 25), false);
  assert.equal(marginLow(null, 25), false);
  assert.equal(marginLow(10, null), false);
});
