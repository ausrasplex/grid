import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MARKUP_ORDER, categoryMarkup, chooseMarkup, cleanMarkupOrder, isDefaultMarkupOrder, markupLabel, readMarkupContext } from "../markups.ts";

test("Grid's order: the most specific place with a % wins", () => {
  const everything = { LINE: 30, KIT: 40, QUOTE: 20, JOB: 15, CLIENT: 18, CATEGORY: 10, BUSINESS: 25 };
  assert.deepEqual(chooseMarkup(everything), { percent: 30, from: "LINE" });
  assert.deepEqual(chooseMarkup({ ...everything, LINE: null }), { percent: 40, from: "KIT" });
  assert.deepEqual(chooseMarkup({ JOB: 15, CLIENT: 18, BUSINESS: 25 }), { percent: 15, from: "JOB" });
  assert.deepEqual(chooseMarkup({ CLIENT: 18, BUSINESS: 25 }), { percent: 18, from: "CLIENT" });
  assert.deepEqual(chooseMarkup({ BUSINESS: 25 }), { percent: 25, from: "BUSINESS" });
  assert.equal(chooseMarkup({}), null);
});

test("a 0% markup counts as set (selling at cost is a choice)", () => {
  assert.deepEqual(chooseMarkup({ JOB: 0, BUSINESS: 25 }), { percent: 0, from: "JOB" });
});

test("a changed order: Category above Client gives cable 10% even for a builder with 18%", () => {
  const order = cleanMarkupOrder(["LINE", "KIT", "QUOTE", "JOB", "CATEGORY", "CLIENT", "BUSINESS"]);
  assert.deepEqual(chooseMarkup({ CLIENT: 18, CATEGORY: 10, BUSINESS: 25 }, order), { percent: 10, from: "CATEGORY" });
  // Their fittings have no category %, so the client's still prices them.
  assert.deepEqual(chooseMarkup({ CLIENT: 18, BUSINESS: 25 }, order), { percent: 18, from: "CLIENT" });
});

test("Business is the fallback wherever it sits", () => {
  const businessHigh = cleanMarkupOrder(["LINE", "KIT", "BUSINESS", "QUOTE", "JOB", "CLIENT", "CATEGORY"]);
  // Nothing above Business: Business wins over a job's % below it.
  assert.deepEqual(chooseMarkup({ JOB: 15, BUSINESS: 25 }, businessHigh), { percent: 25, from: "BUSINESS" });
  // No business % set: the places below it are reached.
  assert.deepEqual(chooseMarkup({ JOB: 15 }, businessHigh), { percent: 15, from: "JOB" });
});

test("Line is always first, whatever's saved", () => {
  const order = cleanMarkupOrder(["BUSINESS", "LINE", "CLIENT"]);
  assert.equal(order[0], "LINE");
  assert.deepEqual(chooseMarkup({ LINE: 30, BUSINESS: 25 }, ["BUSINESS", "LINE"] as never), { percent: 30, from: "LINE" });
});

test("a broken saved order still has every place once", () => {
  const order = cleanMarkupOrder(["CLIENT", "CLIENT", "NONSENSE", 7, "JOB"]);
  assert.deepEqual(order, ["LINE", "CLIENT", "JOB", "KIT", "QUOTE", "CATEGORY", "BUSINESS"]);
  assert.deepEqual(cleanMarkupOrder(null), DEFAULT_MARKUP_ORDER);
  assert.equal(isDefaultMarkupOrder(cleanMarkupOrder(undefined)), true);
  assert.equal(isDefaultMarkupOrder(order), false);
});

test("a subcategory uses its own %, else its parent's", () => {
  const categories = [
    { id: "cable", parentId: null, markupPct: 15 },
    { id: "tps", parentId: "cable", markupPct: null },
    { id: "data", parentId: "cable", markupPct: 30 },
    { id: "fittings", parentId: null, markupPct: null },
  ];
  assert.equal(categoryMarkup("tps", categories), 15);
  assert.equal(categoryMarkup("data", categories), 30);
  assert.equal(categoryMarkup("fittings", categories), null);
  assert.equal(categoryMarkup(null, categories), null);
  assert.equal(categoryMarkup("gone", categories), null);
});

test("labels say where the markup came from", () => {
  assert.equal(markupLabel({ percent: 15, from: "JOB" }), "Job 15%");
  assert.equal(markupLabel({ percent: 18, from: "CLIENT" }, { clientName: "Hammond Builders" }), "Client: Hammond Builders 18%");
  assert.equal(markupLabel({ percent: 15, from: "CATEGORY" }, { categoryName: "Cable" }), "Cable 15%");
  assert.equal(markupLabel({ percent: 25, from: "BUSINESS" }), "Business 25%");
  assert.equal(markupLabel({ percent: 30, from: "LINE" }), "Custom markup 30%");
});

test("a saved context reads back safely", () => {
  assert.equal(readMarkupContext(null), null);
  const context = readMarkupContext({ order: ["LINE", "CLIENT"], job: "15", client: 18, business: 25, categories: { cable: { percent: 15, name: "Cable" }, bad: { percent: "x" } } });
  assert.equal(context?.job, null);
  assert.equal(context?.client, 18);
  assert.deepEqual(Object.keys(context?.categories ?? {}), ["cable"]);
  assert.equal(context?.order.length, 7);
});
