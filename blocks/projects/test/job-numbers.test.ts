import { test } from "node:test";
import assert from "node:assert/strict";
import { nextJobNumberFrom, numberAfterPrefix } from "../job-numbers.ts";

test("the first job gets the starting number", () => {
  assert.equal(nextJobNumberFrom([], { prefix: "J-", startAt: 1001 }), "J-1001");
  assert.equal(nextJobNumberFrom([], { prefix: "SPK-", startAt: 1 }), "SPK-1");
});

test("carries on from the highest number used with the prefix", () => {
  assert.equal(nextJobNumberFrom(["J-1001", "J-1002"], { prefix: "J-", startAt: 1001 }), "J-1003");
  // Typed ones count, so the next is never a clash.
  assert.equal(nextJobNumberFrom(["J-1001", "j-1500"], { prefix: "J-", startAt: 1001 }), "J-1501");
  // A higher starting number jumps ahead.
  assert.equal(nextJobNumberFrom(["J-1001", "J-1002"], { prefix: "J-", startAt: 5000 }), "J-5000");
});

test("numbers with another prefix don't count", () => {
  assert.equal(nextJobNumberFrom(["J-1042", "PO-9999", "Builder 77"], { prefix: "SPK-", startAt: 100 }), "SPK-100");
  assert.equal(nextJobNumberFrom(["J-1042", "SPK-120"], { prefix: "SPK-", startAt: 100 }), "SPK-121");
});

test("no prefix means plain numbers", () => {
  assert.equal(nextJobNumberFrom(["J-2000", "1005"], { prefix: "", startAt: 1001 }), "1006");
});

test("reading the number after a prefix", () => {
  assert.equal(numberAfterPrefix("J-1042", "J-"), 1042);
  assert.equal(numberAfterPrefix("j- 1042", "J-"), 1042);
  assert.equal(numberAfterPrefix("J-1042A", "J-"), null);
  assert.equal(numberAfterPrefix("Q-1042", "J-"), null);
});
