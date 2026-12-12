import { test } from "node:test";
import assert from "node:assert/strict";
import { clauseWords, lineStandardName, lineStandardText, readLineStandards } from "../src/standards.ts";

const clause = { sourceBlockId: "standards", sourceReference: "clause-1", code: "AS/NZS 3000", version: "2018", bookTitle: "Wiring Rules", clause: "3.7.2", heading: "Protection against overload" };

test("a Standard on a line reads as 'As per …' with Cl before a bare number", () => {
  assert.equal(lineStandardText(clause), "As per AS/NZS 3000:2018 Cl 3.7.2");
  assert.equal(clauseWords("Table 3.1"), "Table 3.1");
  assert.equal(lineStandardName({ code: "VIC SIR", version: "", clause: "" }), "VIC SIR");
});

test("a line's stored Standards are tidied: rubbish dropped, the same clause once, at most 20", () => {
  assert.deepEqual(readLineStandards("not a list"), []);
  const read = readLineStandards([clause, { ...clause, heading: "Again" }, { code: "" }, 7, null, { ...clause, sourceReference: "clause-2", heading: "" }]);
  assert.equal(read.length, 2);
  assert.equal(read[1]!.heading, null);
  const many = Array.from({ length: 25 }, (_, index) => ({ ...clause, sourceReference: `clause-${index}` }));
  assert.equal(readLineStandards(many).length, 20);
});
