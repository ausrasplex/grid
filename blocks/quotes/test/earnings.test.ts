import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTaxIncluded } from "../money.ts";

test("a quote made outside Grid: its total including tax split by the default rate", () => {
  assert.deepEqual(splitTaxIncluded(467500, 0.1), { exTaxCents: 425000, taxCents: 42500 });
  assert.deepEqual(splitTaxIncluded(110000, 0.1), { exTaxCents: 100000, taxCents: 10000 });
  // Rounds to the cent, and the two parts always add back up.
  const split = splitTaxIncluded(9999, 0.1);
  assert.equal(split.exTaxCents + split.taxCents, 9999);
  // No tax (GST-free, or no rate set up).
  assert.deepEqual(splitTaxIncluded(50000, 0), { exTaxCents: 50000, taxCents: 0 });
});
