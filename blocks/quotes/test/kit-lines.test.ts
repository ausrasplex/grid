// Kits on quotes (docs/kits-block.md): line markups win over the quote's,
// fixed-price Kit lines are never marked up, and a Kit shown as one line is
// one row on the PDF while its indexes stay the snapshot's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculate, withKits } from "../money.ts";
import { displayRows, type QuoteSnapshot } from "../snapshot.ts";

const gst = { id: "gst", label: "GST", rate: 0.1 };
const settings = { pricesIncludeTax: false, rounding: "LINE" as const, codes: [gst] };

test("a line's own markup wins over the quote's materials markup", () => {
  const totals = calculate(
    [
      { qty: 1, unitCents: 999, unitCostCents: 1000, taxCodeId: "gst", material: true, markupPct: 50 },
      { qty: 1, unitCents: 999, unitCostCents: 1000, taxCodeId: "gst", material: true },
    ],
    { ...settings, materialsMarkupPct: 20 },
  );
  assert.equal(totals.lines[0]!.unitCents, 1500);
  assert.equal(totals.lines[1]!.unitCents, 1200);
});

test("a line's own markup prices it even with the quote's markup off", () => {
  const totals = calculate([{ qty: 2, unitCents: 999, unitCostCents: 1000, taxCodeId: "gst", material: true, markupPct: 25 }], settings);
  assert.equal(totals.lines[0]!.unitCents, 1250);
  assert.equal(totals.lines[0]!.markedUp, true);
  assert.equal(totals.subtotalExCents, 2500);
});

test("fixed-price Kit lines keep their price whatever the markup", () => {
  const totals = calculate([{ qty: 1, unitCents: 4321, unitCostCents: 1000, taxCodeId: "gst", material: true, markupPct: 50, fixedPrice: true }], { ...settings, materialsMarkupPct: 30 });
  assert.equal(totals.lines[0]!.unitCents, 4321);
  assert.equal(totals.lines[0]!.markedUp, false);
});

test("withKits keeps a Kit's lines together where its first line is", () => {
  const items: { line: { id: string; kitGroup: string | null }; index: number }[] = [
    { line: { id: "a", kitGroup: "k1" }, index: 0 },
    { line: { id: "b", kitGroup: null }, index: 1 },
    { line: { id: "c", kitGroup: "k1" }, index: 2 },
  ];
  const entries = withKits(items);
  assert.equal(entries.length, 2);
  assert.equal(entries[0]!.kind, "kit");
  assert.deepEqual(entries[0]!.kind === "kit" && entries[0]!.items.map((item) => item.line.id), ["a", "c"]);
});

const line = (overrides: Partial<QuoteSnapshot["lines"][number]>): QuoteSnapshot["lines"][number] => ({
  section: null,
  description: "Line",
  qty: 1,
  unit: "each",
  unitCents: 1000,
  amountCents: 1000,
  taxLabel: "GST",
  taxRate: 0.1,
  optional: false,
  ...overrides,
});

test("a Kit shown as one line is a single row with its description under it", () => {
  const kit = { group: "k1", name: "Replace downlight", detail: "Remove old fitting, supply and fit LED", qty: 6, display: "LINE" as const };
  const rows = displayRows([
    line({ description: "Labour", qty: 3, unit: "hr", unitCents: 9500, amountCents: 28500, kit }),
    line({ description: "LED downlight", qty: 6, unitCents: 2500, amountCents: 15000, kit }),
    line({ description: "Smoke alarm", optional: true }),
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.description, "Replace downlight");
  assert.equal(rows[0]!.detail, "Remove old fitting, supply and fit LED");
  assert.equal(rows[0]!.qty, 6);
  assert.equal(rows[0]!.amountCents, 43500);
  assert.equal(rows[0]!.unitCents, 7250);
  assert.equal(rows[0]!.index, 0);
  // The optional extra keeps its own index, so the client's choice still matches.
  assert.equal(rows[1]!.index, 2);
});

test("an itemised Kit shows every line", () => {
  const kit = { group: "k1", name: "Replace downlight", detail: null, qty: 1, display: "ITEMISED" as const };
  const rows = displayRows([line({ kit }), line({ kit }), line({})]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.index), [0, 1, 2]);
});

test("quotes sent before Kits show as they always did", () => {
  const rows = displayRows([line({ section: "A" }), line({ section: "B" })]);
  assert.deepEqual(rows.map((row) => [row.section, row.index]), [["A", 0], ["B", 1]]);
});

import { estimateRange } from "../snapshot.ts";

test("an estimate's range is its total ± the %", () => {
  assert.deepEqual(estimateRange(700000, 10), { lowCents: 630000, highCents: 770000 });
  assert.deepEqual(estimateRange(12345, 0), { lowCents: 12345, highCents: 12345 });
});
