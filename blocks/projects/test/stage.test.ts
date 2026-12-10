import { test } from "node:test";
import assert from "node:assert/strict";
import { nextStage, stageWord } from "../stage.ts";

test("a job's stage only moves forwards: New, Quoted, Active", () => {
  assert.equal(nextStage("NEW", "QUOTED"), "QUOTED");
  assert.equal(nextStage("QUOTED", null), null);
  assert.equal(nextStage("NEW", null), null, "a visit done or an invoice made before any quote");
  assert.equal(nextStage(null, "QUOTED"), undefined, "an Active job stays Active");
  assert.equal(nextStage(null, "NEW"), undefined);
});

test("a quote no longer with the client takes Quoted back to New, and only that", () => {
  assert.equal(nextStage("QUOTED", "NEW"), "NEW");
  assert.equal(nextStage("NEW", "NEW"), undefined);
  assert.equal(nextStage(null, "NEW"), undefined);
});

test("the word shown in place of Active", () => {
  assert.equal(stageWord("NEW"), "New");
  assert.equal(stageWord("QUOTED"), "Quoted");
  assert.equal(stageWord(null), "Active");
  assert.equal(stageWord("SOMETHING_ELSE"), "Active");
});
