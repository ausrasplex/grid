import { test } from "node:test";
import assert from "node:assert/strict";
import { calculate } from "../money.ts";
import { cleanMarkupOrder, type MarkupContext } from "@grid/block-materials/markups";

const codes = [{ id: "gst", label: "GST", rate: 0.1 }];
const context = (changes: Partial<MarkupContext> = {}): MarkupContext => ({
  order: cleanMarkupOrder(undefined),
  job: null,
  client: null,
  clientName: null,
  business: null,
  categories: {},
  forClientId: null,
  forProjectId: null,
  ...changes,
});
// A $10.00 (cost) TPS line in the Cable category, price list sell $99.
const cable = { qty: 1, unitCents: 9900, unitCostCents: 1000, taxCodeId: "gst", material: true, categoryId: "cable" };
const price = (line: object, markupContext: MarkupContext | null, quoteMarkup: number | null = null) =>
  calculate([{ ...cable, ...line }], { pricesIncludeTax: false, rounding: "LINE", codes, materialsMarkupPct: quoteMarkup, markupContext }).lines[0]!;

test("no context: priced as before (line, Kit, quote, else its own price)", () => {
  assert.equal(price({}, null).unitCents, 9900);
  assert.equal(price({}, null, 20).unitCents, 1200);
  assert.equal(price({ markupPct: 30 }, null, 20).unitCents, 1300);
  assert.equal(price({ markupPct: 40, markupFrom: "KIT" }, null, 20).markup?.from, "KIT");
});

test("business, category, client and job markups price the line", () => {
  assert.deepEqual(price({}, context({ business: 25 })).markup, { percent: 25, from: "BUSINESS" });
  assert.equal(price({}, context({ business: 25 })).unitCents, 1250);
  assert.deepEqual(price({}, context({ business: 25, categories: { cable: { percent: 15, name: "Cable" } } })).markup, { percent: 15, from: "CATEGORY" });
  assert.deepEqual(price({}, context({ business: 25, client: 18, categories: { cable: { percent: 15, name: "Cable" } } })).markup, { percent: 18, from: "CLIENT" });
  assert.deepEqual(price({}, context({ business: 25, client: 18, job: 15 })).markup, { percent: 15, from: "JOB" });
  // The quote's own % still beats the job's in Grid's order.
  assert.deepEqual(price({}, context({ job: 15 }), 20).markup, { percent: 20, from: "QUOTE" });
});

test("the business's order is followed", () => {
  const categoryFirst = context({ client: 18, categories: { cable: { percent: 10, name: "Cable" } }, order: cleanMarkupOrder(["LINE", "KIT", "QUOTE", "JOB", "CATEGORY", "CLIENT", "BUSINESS"]) });
  assert.deepEqual(price({}, categoryFirst).markup, { percent: 10, from: "CATEGORY" });
  assert.deepEqual(price({ categoryId: "fittings" }, categoryFirst).markup, { percent: 18, from: "CLIENT" });
});

test("no cost, labour and fixed-price Kits aren't marked up", () => {
  assert.equal(price({ unitCostCents: null }, context({ business: 25 })).unitCents, 9900);
  assert.equal(price({ material: false }, context({ business: 25 })).unitCents, 9900);
  assert.equal(price({ fixedPrice: true }, context({ business: 25 })).markup, null);
});
