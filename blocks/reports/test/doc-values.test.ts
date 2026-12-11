import { test } from "node:test";
import assert from "node:assert/strict";
import { reportValues, sampleReport, standardLineText } from "../doc/values.ts";

test("a Standard line reads like the book", () => {
  assert.equal(standardLineText({ name: "AS/NZS 3000:2018", bookTitle: "Wiring Rules", clause: "3.7.2", clauseHeading: "Connections", note: null }), "AS/NZS 3000:2018 Cl 3.7.2 – Connections");
  assert.equal(standardLineText({ name: "AS/NZS 3000:2018", bookTitle: null, clause: "Table 3.1", clauseHeading: null, note: null }), "AS/NZS 3000:2018 Table 3.1");
});

test("placeholders from a sent report, and a draft with no revision yet", () => {
  const sent = reportValues(sampleReport());
  assert.equal(sent.report_number, "R-1001");
  assert.equal(sent.report_revision, "Rev A");
  assert.equal(sent.prepared_by_licence, "A123456");
  assert.equal(sent.client_first_name, "Sam");
  assert.equal(sent.report_item_count, "3");
  // No Standards (they come with a Standards Block): the line is left out.
  assert.equal(sent.report_standards, null);
  const draft = reportValues({ ...sampleReport(), draft: true, revision: "B" });
  assert.equal(draft.report_revision, null);
});
