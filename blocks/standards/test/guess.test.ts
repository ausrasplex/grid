import { test } from "node:test";
import assert from "node:assert/strict";
import { clauseFromLine, guessClauses, headingAtMatch, isContentsPage, linesOf, type Word } from "../guess.ts";

/** A line of words at a height, spaced across the page. */
const line = (top: number, text: string): Word[] => text.split(" ").map((word, index) => [0.1 + index * 0.05, top, 0.14 + index * 0.05, top + 0.012, word]);

test("words become lines, top to bottom and left to right", () => {
  const words = [...line(0.3, "second line"), ...line(0.1, "first line here")].reverse();
  assert.deepEqual(linesOf(words), ["first line here", "second line"]);
});

test("a heading line is a clause; body text isn't", () => {
  assert.deepEqual(clauseFromLine("3.7.2 Protection against overload"), { kind: "CLAUSE", number: "3.7.2", heading: "Protection against overload", contentsPage: null });
  assert.deepEqual(clauseFromLine("Table 3.1 Minimum size of conductors"), { kind: "TABLE", number: "3.1", heading: "Minimum size of conductors", contentsPage: null });
  assert.deepEqual(clauseFromLine("APPENDIX B CIRCUIT ARRANGEMENTS"), { kind: "APPENDIX", number: "B", heading: "CIRCUIT ARRANGEMENTS", contentsPage: null });
  assert.equal(clauseFromLine("2 m above the floor level"), null);
  assert.equal(clauseFromLine("1000 V a.c. or 1500 V d.c."), null);
  assert.equal(clauseFromLine("3.7.2 The cable shall be sized. it must also"), null);
  assert.equal(clauseFromLine("Protection against overload"), null);
  assert.equal(clauseFromLine("2018 Edition of the Wiring Rules"), null);
});

test("contents lines give the printed page", () => {
  assert.deepEqual(clauseFromLine("3.7.2 Protection against overload .......... 119"), { kind: "CLAUSE", number: "3.7.2", heading: "Protection against overload", contentsPage: "119" });
  assert.equal(clauseFromLine("2.6.3 Additional protection by RCDs . . . . . . 62")?.contentsPage, "62");
});

test("contents and body join up: printed page from contents, PDF page from the body", () => {
  const pages: Word[][] = [
    [...line(0.1, "CONTENTS"), ...line(0.2, "2.6.3 Additional protection by RCDs ........ 62"), ...line(0.25, "3.7.2 Protection against overload ........ 119")],
    [...line(0.1, "2.6.3 Additional protection by residual current devices"), ...line(0.2, "Every final subcircuit shall be protected by an RCD.")],
    [...line(0.1, "3.7 Protection against overload current"), ...line(0.3, "3.7.2 Protection against overload")],
  ];
  assert.deepEqual(guessClauses(pages), [
    { kind: "CLAUSE", number: "2.6.3", heading: "Additional protection by residual current devices", pdfPage: 2, page: "62" },
    { kind: "CLAUSE", number: "3.7", heading: "Protection against overload current", pdfPage: 3, page: null },
    { kind: "CLAUSE", number: "3.7.2", heading: "Protection against overload", pdfPage: 3, page: "119" },
  ]);
});

test("a match on a page sits under the heading above it", () => {
  const page: Word[] = [...line(0.1, "3 METERING"), ...line(0.15, "3.1 Meter position"), ...line(0.2, "Shall be accessible."), ...line(0.3, "3.2.4 Access to meters"), ...line(0.35, "Keys shall be kept.")];
  assert.deepEqual(headingAtMatch(page, "meter"), { kind: "CLAUSE", number: "3" });
  assert.deepEqual(headingAtMatch(page, "accessible"), { kind: "CLAUSE", number: "3.1" });
  assert.deepEqual(headingAtMatch(page, "keys"), { kind: "CLAUSE", number: "3.2.4" });
  assert.equal(headingAtMatch(page, "transformer"), null);
  const carriedOver: Word[] = [...line(0.1, "the keys are kept."), ...line(0.2, "4 SERVICE FUSES")];
  assert.equal(headingAtMatch(carriedOver, "keys"), "above");
  assert.deepEqual(headingAtMatch(page, '"access to" -fuse'), { kind: "CLAUSE", number: "3.1" });
});

test("a match in an appendix sits under the appendix", () => {
  const page: Word[] = [...line(0.1, "APPENDIX A METER BOX LAYOUTS"), ...line(0.2, "Sample layouts.")];
  assert.deepEqual(headingAtMatch(page, "sample"), { kind: "APPENDIX", number: "A" });
});

test("a contents page is told apart", () => {
  const contents: Word[] = [...line(0.1, "1 GENERAL ........ 3"), ...line(0.15, "1.1 Scope ........ 3"), ...line(0.2, "2 SUPPLY ........ 4")];
  assert.equal(isContentsPage(contents), true);
  assert.equal(isContentsPage(line(0.1, "3.1 Meter position")), false);
});
