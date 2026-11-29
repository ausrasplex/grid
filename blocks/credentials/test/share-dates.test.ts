import { test } from "node:test";
import assert from "node:assert/strict";
import { endOfDay, shareEndsAt } from "../share-dates.ts";

test("a chosen day ends at 11:59:59 pm in Melbourne, daylight saving or not", () => {
  // Summer: AEDT, 11 hours ahead of UTC.
  assert.equal(endOfDay("2026-12-06", "Australia/Melbourne").toISOString(), "2026-12-06T12:59:59.000Z");
  // Winter: AEST, 10 hours ahead.
  assert.equal(endOfDay("2027-07-01", "Australia/Melbourne").toISOString(), "2027-07-01T13:59:59.000Z");
  // The day daylight saving ends (5 April 2026): the evening is already AEST.
  assert.equal(endOfDay("2026-04-05", "Australia/Melbourne").toISOString(), "2026-04-05T13:59:59.000Z");
  // Brisbane has no daylight saving.
  assert.equal(endOfDay("2026-12-06", "Australia/Brisbane").toISOString(), "2026-12-06T13:59:59.000Z");
});

test("a link runs for the days picked, or to the end of the chosen day", () => {
  const now = Date.parse("2026-11-29T11:00:00Z");
  assert.equal(shareEndsAt({ days: 1 }, now).toISOString(), "2026-11-30T11:00:00.000Z");
  assert.equal(shareEndsAt({ days: 30 }, now).toISOString(), "2026-12-29T11:00:00.000Z");
  assert.equal(shareEndsAt({ endsOn: "2026-12-06" }, now, "Australia/Melbourne").toISOString(), "2026-12-06T12:59:59.000Z");
});
