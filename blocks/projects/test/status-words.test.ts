import { test } from "node:test";
import assert from "node:assert/strict";
import { jobStatusWord } from "../status-words.ts";

test("a Quoting job with only Estimates says Estimating", () => {
  assert.equal(jobStatusWord("QUOTING", "ESTIMATING"), "Estimating");
  assert.equal(jobStatusWord("QUOTING", null), "Quoting");
  assert.equal(jobStatusWord("COMPLETED", "ESTIMATING"), "Finished");
  assert.equal(jobStatusWord("NOT_WON"), "Not won");
  assert.equal(jobStatusWord("ACTIVE"), null);
});
