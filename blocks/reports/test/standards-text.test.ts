import { test } from "node:test";
import assert from "node:assert/strict";
import { clauseLabel, referenceLine, splitStandardName, standardName } from "../standards-text.ts";

test("a book's name is its code and version", () => {
  assert.equal(standardName("AS/NZS 3000", "2018"), "AS/NZS 3000:2018");
  assert.equal(standardName("AS/NZS 3000", ""), "AS/NZS 3000");
  assert.equal(standardName(" AS/NZS 3000 ", null), "AS/NZS 3000");
});

test("AS/NZS 3000:2018 typed in one box splits into code and version", () => {
  assert.deepEqual(splitStandardName("AS/NZS 3000:2018"), { code: "AS/NZS 3000", version: "2018" });
  assert.deepEqual(splitStandardName("AS/NZS  3008.1.1 : 2017"), { code: "AS/NZS 3008.1.1", version: "2017" });
  // A version typed in its own box wins.
  assert.deepEqual(splitStandardName("AS/NZS 3000:2007", "2018"), { code: "AS/NZS 3000", version: "2018" });
  assert.deepEqual(splitStandardName("AS/NZS 3000", "2018"), { code: "AS/NZS 3000", version: "2018" });
  assert.deepEqual(splitStandardName("AS/NZS 3000:"), { code: "AS/NZS 3000", version: "" });
});

test("clauses read like the book", () => {
  assert.equal(clauseLabel("3.7.2"), "Cl 3.7.2");
  assert.equal(clauseLabel("Clause 3.7.2"), "Clause 3.7.2");
  assert.equal(clauseLabel("Table 3.1"), "Table 3.1");
  assert.equal(clauseLabel("  "), null);
  assert.equal(referenceLine({ code: "AS/NZS 3000", version: "2018", clause: "2.6.3.2", clauseHeading: "RCD protection" }), "AS/NZS 3000:2018 Cl 2.6.3.2 – RCD protection");
  assert.equal(referenceLine({ code: "AS/NZS 3000", version: "2018" }), "AS/NZS 3000:2018");
});
