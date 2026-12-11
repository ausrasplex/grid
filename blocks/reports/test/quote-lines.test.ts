import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteLineText, quoteLinesFor } from "../quote-lines.ts";

const items = [
  { id: "a", title: "Loose wiring", severityName: "Dangerous" },
  { id: "b", title: "Missing labelling", severityName: null },
  { id: "c", title: " No RCD protection ", severityName: "High" },
];

test("the severity goes in the line only when asked", () => {
  assert.equal(quoteLineText(items[0]!, true), "Loose wiring (Dangerous)");
  assert.equal(quoteLineText(items[0]!, false), "Loose wiring");
  assert.equal(quoteLineText(items[1]!, true), "Missing labelling");
  assert.equal(quoteLineText(items[2]!, true), "No RCD protection (High)");
});

test("picked items in report order, fixed unless ticked optional", () => {
  const lines = quoteLinesFor(items, { itemIds: ["c", "a"], optionalIds: ["c", "b"], withSeverity: true });
  assert.deepEqual(lines, [
    { itemId: "a", description: "Loose wiring (Dangerous)", optional: false },
    { itemId: "c", description: "No RCD protection (High)", optional: true },
  ]);
});
