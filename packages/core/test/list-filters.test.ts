import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeFilterGroups, optionsFromNames } from "../src/list-filters.ts";

test("groups with the same key from two Blocks become one", () => {
  const merged = mergeFilterGroups([
    { key: "looseEnds", title: "Loose ends", order: 50, options: [{ value: "reportDraft", label: "Report not sent" }], matches: { jobA: ["reportDraft"] } },
    { key: "money", title: "Money", order: 40, options: [{ value: "unpaid", label: "Unpaid" }], matches: { jobA: ["unpaid"] } },
    { key: "looseEnds", title: "Loose ends", order: 50, options: [{ value: "checklistLeft", label: "Checklist items left" }], matches: { jobA: ["checklistLeft"], jobB: ["checklistLeft"] } },
  ]);
  assert.deepEqual(merged.map((group) => group.key), ["money", "looseEnds"], "in order");
  const looseEnds = merged[1]!;
  assert.deepEqual(looseEnds.options.map((option) => option.value), ["reportDraft", "checklistLeft"]);
  assert.deepEqual(looseEnds.matches, { jobA: ["reportDraft", "checklistLeft"], jobB: ["checklistLeft"] });
});

test("a group with nothing to choose is left out", () => {
  assert.deepEqual(mergeFilterGroups([{ key: "lead", title: "Lead source", order: 60, options: [], matches: {} }]), []);
});

test("names become options once each, A to Z, blanks dropped", () => {
  assert.deepEqual(optionsFromNames(["Coburg", " Brunswick", "", "Coburg"]), [
    { value: "Brunswick", label: "Brunswick" },
    { value: "Coburg", label: "Coburg" },
  ]);
});
