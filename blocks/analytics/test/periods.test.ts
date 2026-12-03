import { test } from "node:test";
import assert from "node:assert/strict";
import { percentChange, periodFor, rangeFromParam, rank, weeksIn } from "../periods.ts";

test("this week: Monday to Sunday, last week before it", () => {
  assert.deepEqual(periodFor("thisWeek", "2026-12-04"), {
    range: "thisWeek",
    firstDay: "2026-11-30",
    lastDay: "2026-12-06",
    label: "This week",
    previous: { firstDay: "2026-11-23", lastDay: "2026-11-29", label: "Last week" },
  });
  // A Sunday belongs to the week that started the Monday before.
  assert.equal(periodFor("thisWeek", "2026-12-06").firstDay, "2026-11-30");
});

test("this month, across a new year", () => {
  const january = periodFor("thisMonth", "2027-01-15");
  assert.deepEqual([january.firstDay, january.lastDay], ["2027-01-01", "2027-01-31"]);
  assert.deepEqual([january.previous.firstDay, january.previous.lastDay], ["2026-12-01", "2026-12-31"]);
  // February in a leap year.
  assert.equal(periodFor("thisMonth", "2028-02-10").lastDay, "2028-02-29");
});

test("this quarter: calendar quarters", () => {
  const quarter = periodFor("thisQuarter", "2026-12-04");
  assert.deepEqual([quarter.firstDay, quarter.lastDay], ["2026-10-01", "2026-12-31"]);
  assert.deepEqual([quarter.previous.firstDay, quarter.previous.lastDay], ["2026-07-01", "2026-09-30"]);
  const first = periodFor("thisQuarter", "2027-02-01");
  assert.deepEqual([first.previous.firstDay, first.previous.lastDay], ["2026-10-01", "2026-12-31"]);
});

test("this financial year: 1 July to 30 June", () => {
  const december = periodFor("thisFinancialYear", "2026-12-04");
  assert.deepEqual([december.firstDay, december.lastDay, december.label], ["2026-07-01", "2027-06-30", "FY 2026–27"]);
  assert.deepEqual([december.previous.firstDay, december.previous.lastDay, december.previous.label], ["2025-07-01", "2026-06-30", "FY 2025–26"]);
  const june = periodFor("thisFinancialYear", "2027-06-30");
  assert.equal(june.firstDay, "2026-07-01");
  assert.equal(periodFor("thisFinancialYear", "2027-07-01").firstDay, "2027-07-01");
});

test("ranges from page addresses fall back to this month", () => {
  assert.equal(rangeFromParam("thisQuarter"), "thisQuarter");
  assert.equal(rangeFromParam("forever"), "thisMonth");
  assert.equal(rangeFromParam(undefined), "thisMonth");
});

test("weeks that touch a period", () => {
  assert.deepEqual(weeksIn("2026-12-01", "2026-12-31"), ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
});

test("ranking: biggest first, ties alphabetical, cut to the top N", () => {
  const entries = [
    { key: "b", label: "Brunswick", count: 3 },
    { key: "a", label: "Ascot Vale", count: 3 },
    { key: "c", label: "Coburg", count: 5 },
    { key: "d", label: "Docklands", count: 1 },
  ];
  assert.deepEqual(rank(entries).map((entry) => entry.label), ["Coburg", "Ascot Vale", "Brunswick", "Docklands"]);
  assert.deepEqual(rank(entries, 2).map((entry) => entry.label), ["Coburg", "Ascot Vale"]);
  assert.deepEqual(rank(entries, 10).length, 4);
});

test("percent change against the period before", () => {
  assert.equal(percentChange(6, 4), 50);
  assert.equal(percentChange(3, 4), -25);
  assert.equal(percentChange(5, 0), null);
});

test("busiest days: most visits first, ties in week order", async () => {
  const { busiestDays } = await import("../periods.ts");
  const perWeekday = [4, 6, 4, 0, 2, 1, 0]; // Mon–Sun
  assert.deepEqual(busiestDays(perWeekday, 3).map((day) => `${day.label} ${day.count}`), ["Tuesday 6", "Monday 4", "Wednesday 4"]);
  assert.equal(busiestDays(perWeekday).length, 7);
});
