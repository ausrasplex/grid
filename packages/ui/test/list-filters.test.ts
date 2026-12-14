import { test } from "node:test";
import assert from "node:assert/strict";
import { dateRange, inDateRange, paramsToQuery, queryToParams, rowMatchesGroups, type FilterGroupData } from "../src/lib/list-filters.ts";

test("filters go into the web address and back the same, keys A to Z", () => {
  const query = paramsToQuery({ tab: ["finished"], money: ["unpaid", "overdue"], suburb: ["Brunswick East"] });
  assert.equal(query, "money=unpaid&money=overdue&suburb=Brunswick+East&tab=finished");
  assert.deepEqual(queryToParams(query, ["tab", "money", "suburb"]), { tab: ["finished"], money: ["unpaid", "overdue"], suburb: ["Brunswick East"] });
});

test("only the keys asked for are read; with none asked, every key but the search words", () => {
  assert.deepEqual(queryToParams("?tab=archived&q=smith&other=1", ["tab"]), { tab: ["archived"] });
  assert.deepEqual(queryToParams("?tab=archived&q=smith&kind=MANAGED"), { tab: ["archived"], kind: ["MANAGED"] });
});

const groups: FilterGroupData[] = [
  { key: "money", title: "Money", order: 40, options: [], matches: { jobA: ["unpaid", "overdue"], jobB: ["paid"] } },
  { key: "suburb", title: "Suburb", order: 25, options: [], matches: { jobA: ["Coburg"], jobB: ["Brunswick"], jobC: ["Coburg"] } },
];

test("any choice in a group will do; every group must match", () => {
  const params = { money: ["overdue", "paid"], suburb: ["Coburg"] };
  assert.equal(rowMatchesGroups("jobA", groups, params), true);
  assert.equal(rowMatchesGroups("jobB", groups, params), false, "paid, but in Brunswick");
  assert.equal(rowMatchesGroups("jobC", groups, params), false, "no invoices at all");
  assert.equal(rowMatchesGroups("jobC", groups, params, "money"), true, "counting Money leaves Money out");
});

test("This week runs Monday to Sunday", () => {
  // Tuesday 15 December 2026.
  assert.deepEqual(dateRange("week", new Date(2026, 11, 15)), { from: "2026-12-14", to: "2026-12-20" });
  // A Sunday belongs to the week before.
  assert.deepEqual(dateRange("week", new Date(2026, 11, 20)), { from: "2026-12-14", to: "2026-12-20" });
});

test("This month and the Australian financial year", () => {
  assert.deepEqual(dateRange("month", new Date(2027, 1, 10)), { from: "2027-02-01", to: "2027-02-28" });
  assert.deepEqual(dateRange("fy", new Date(2026, 11, 15)), { from: "2026-07-01", to: "2027-06-30" });
  assert.deepEqual(dateRange("fy", new Date(2027, 5, 30)), { from: "2026-07-01", to: "2027-06-30" });
  assert.deepEqual(dateRange("fy", new Date(2027, 6, 1)), { from: "2027-07-01", to: "2028-06-30" });
});

test("a custom range can be open at either end, and both days count", () => {
  const range = dateRange("custom", new Date(), { from: "2026-12-01" });
  assert.equal(inDateRange(new Date(2026, 11, 1, 6, 30), range), true);
  assert.equal(inDateRange(new Date(2026, 10, 30, 23, 59), range), false);
  assert.equal(inDateRange(new Date(2027, 0, 1), { from: null, to: "2026-12-31" }), false);
});
