import { test } from "node:test";
import assert from "node:assert/strict";
import { busyDayMarker, dayDots, fortnightMondays, monthGridDays, monthStartOf, monthWords, moveMonth, weekRangeWords } from "../calendar.ts";

test("the month's calendar shows whole weeks, Monday to Sunday", () => {
  // December 2026 starts on a Tuesday and ends on a Thursday.
  const december = monthGridDays("2026-12-01");
  assert.equal(december[0], "2026-11-30");
  assert.equal(december.at(-1), "2027-01-03");
  assert.equal(december.length, 35);
  // February 2027 starts on a Monday and ends on a Sunday: exactly four weeks.
  const february = monthGridDays("2027-02-01");
  assert.equal(february[0], "2027-02-01");
  assert.equal(february.at(-1), "2027-02-28");
  assert.equal(february.length, 28);
  // August 2027 starts on a Sunday: six rows.
  assert.equal(monthGridDays("2027-08-01").length, 42);
});

test("moving between months crosses years", () => {
  assert.equal(moveMonth("2026-12-01", 1), "2027-01-01");
  assert.equal(moveMonth("2027-01-01", -1), "2026-12-01");
  assert.equal(monthStartOf("2026-12-17"), "2026-12-01");
  assert.equal(monthWords("2026-12-01"), "December 2026");
});

test("the fortnight is this week and next, from Monday", () => {
  assert.deepEqual(fortnightMondays("2026-12-09"), ["2026-12-07", "2026-12-14"]);
  // A Sunday is still the end of this week.
  assert.deepEqual(fortnightMondays("2026-12-06"), ["2026-11-30", "2026-12-07"]);
});

test("a week's dates read plainly, with both months when it crosses one", () => {
  assert.equal(weekRangeWords("2026-12-07"), "Mon 7 – Sun 13 Dec");
  assert.equal(weekRangeWords("2026-12-28"), "Mon 28 Dec – Sun 3 Jan");
});

test("busy days are Full at the limit and Over past it", () => {
  assert.equal(busyDayMarker(3, 4), null);
  assert.equal(busyDayMarker(4, 4), "Full");
  assert.equal(busyDayMarker(5, 4), "Over");
  assert.equal(busyDayMarker(9, null), null);
});

test("a day shows up to four dots, hollow for tentative, then a plus", () => {
  const visits = [{ isTentative: false }, { isTentative: true }, { isTentative: false }, { isTentative: false }, { isTentative: false }];
  const { dots, hasMore } = dayDots(visits);
  assert.equal(dots.length, 4);
  assert.equal(dots[1]!.isTentative, true);
  assert.equal(hasMore, true);
  assert.equal(dayDots(visits.slice(0, 2)).hasMore, false);
});
