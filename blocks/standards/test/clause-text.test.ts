import { test } from "node:test";
import assert from "node:assert/strict";
import { amendmentsOf, clauseLabel, clauseSortKey, codeKey, editionRank, parentNumber, referenceText, splitClause, splitStandardName, standardName } from "../clause-text.ts";

test("a clause typed as it reads splits into kind, number and heading", () => {
  assert.deepEqual(splitClause("3.7.2 Protection against overload"), { kind: "CLAUSE", number: "3.7.2", heading: "Protection against overload" });
  assert.deepEqual(splitClause("Cl 2.6.3 – RCDs"), { kind: "CLAUSE", number: "2.6.3", heading: "RCDs" });
  assert.deepEqual(splitClause("Table 3.1 Minimum cable sizes"), { kind: "TABLE", number: "3.1", heading: "Minimum cable sizes" });
  assert.deepEqual(splitClause("fig. 2.4: Earthing"), { kind: "FIGURE", number: "2.4", heading: "Earthing" });
  assert.deepEqual(splitClause("Appendix B Testing"), { kind: "APPENDIX", number: "B", heading: "Testing" });
  assert.deepEqual(splitClause("B4.2 Verification"), { kind: "CLAUSE", number: "B4.2", heading: "Verification" });
  assert.deepEqual(splitClause("8"), { kind: "CLAUSE", number: "8", heading: "" });
});

test("words with no number aren't a clause, and a lone letter only counts for an appendix", () => {
  assert.equal(splitClause("Protection against overload").number, "");
  assert.equal(splitClause("A heading").number, "");
});

test("clauses sort the way the book runs", () => {
  const numbers = ["10", "2.10", "2", "2.6.3", "2.6"];
  const sorted = [...numbers].sort((first, second) => clauseSortKey("CLAUSE", first).localeCompare(clauseSortKey("CLAUSE", second)));
  assert.deepEqual(sorted, ["2", "2.6", "2.6.3", "2.10", "10"]);
  assert.ok(clauseSortKey("CLAUSE", "9.9") < clauseSortKey("TABLE", "1.1"));
  assert.ok(clauseSortKey("APPENDIX", "A") < clauseSortKey("APPENDIX", "B"));
});

test("labels and references", () => {
  assert.equal(clauseLabel("CLAUSE", "3.7.2"), "Cl 3.7.2");
  assert.equal(clauseLabel("TABLE", "3.1"), "Table 3.1");
  assert.equal(referenceText({ code: "AS/NZS 3000", version: "2018", kind: "CLAUSE", number: "3.7.2", heading: "Protection against overload" }), "AS/NZS 3000:2018 Cl 3.7.2 – Protection against overload");
  assert.equal(standardName("AS/NZS 3000", ""), "AS/NZS 3000");
  assert.deepEqual(splitStandardName("AS/NZS 3008.1.1:2017"), { code: "AS/NZS 3008.1.1", version: "2017" });
  assert.equal(parentNumber("3.7.2"), "3.7");
  assert.equal(parentNumber("3"), null);
  assert.equal(codeKey(" as/nzs   3000 "), "AS/NZS 3000");
});

test("the job's edition first, then Current, then superseded; never by year", () => {
  const older = { id: "old", code: "AS/NZS 3000", supersededById: "new" };
  const newer = { id: "new", code: "AS/NZS 3000", supersededById: null };
  const none = new Map<string, string>();
  assert.ok(editionRank(newer, none) < editionRank(older, none));
  const builtToOld = new Map([["AS/NZS 3000", "old"]]);
  assert.ok(editionRank(older, builtToOld) < editionRank(newer, builtToOld));
});

test("amendments read back tidy", () => {
  assert.deepEqual(amendmentsOf([{ number: " 2 ", year: 2021 }, { number: "" }, "rubbish", null]), [{ number: "2", year: "2021", note: "" }]);
  assert.deepEqual(amendmentsOf(null), []);
});
