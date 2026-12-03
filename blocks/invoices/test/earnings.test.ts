import { test } from "node:test";
import assert from "node:assert/strict";
import { splitPayment } from "../maths.ts";

test("a payment splits into ex tax and tax like its invoice", () => {
  // $2,200 invoice with $200 GST: a $1,100 part payment is $1,000 + $100.
  assert.deepEqual(splitPayment(110000, { subtotalExCents: 200000, totalCents: 220000 }), { exTaxCents: 100000, taxCents: 10000 });
  // Paid in full.
  assert.deepEqual(splitPayment(467500, { subtotalExCents: 425000, totalCents: 467500 }), { exTaxCents: 425000, taxCents: 42500 });
  // Odd cents still add back up to the payment.
  const split = splitPayment(33333, { subtotalExCents: 200000, totalCents: 220000 });
  assert.equal(split.exTaxCents + split.taxCents, 33333);
  // No tax on the invoice, or no snapshot: all of it is ex tax.
  assert.deepEqual(splitPayment(50000, { subtotalExCents: 50000, totalCents: 50000 }), { exTaxCents: 50000, taxCents: 0 });
  assert.deepEqual(splitPayment(50000, null), { exTaxCents: 50000, taxCents: 0 });
});
