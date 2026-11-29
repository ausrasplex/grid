import { test } from "node:test";
import assert from "node:assert/strict";
import { formatNumber, invoiceTotals, isOverdue, paymentStatus } from "../maths.ts";

const gst = { taxLabel: "GST", taxRate: 0.1 };

test("prices without tax get GST added", () => {
  const totals = invoiceTotals([{ qty: 2, unitCents: 12500, ...gst }, { qty: 1, unitCents: 9000, taxLabel: "GST-free", taxRate: 0 }], false);
  assert.equal(totals.subtotalExCents, 34000);
  assert.equal(totals.taxCents, 2500);
  assert.equal(totals.totalCents, 36500);
  assert.deepEqual(
    totals.taxByCode.map((code) => [code.label, code.taxCents]),
    [
      ["GST", 2500],
      ["GST-free", 0],
    ],
  );
});

test("prices with tax have the GST taken out", () => {
  const totals = invoiceTotals([{ qty: 1, unitCents: 11000, ...gst }], true);
  assert.equal(totals.totalCents, 11000);
  assert.equal(totals.taxCents, 1000);
});

test("payments decide paid, part paid or owing", () => {
  assert.equal(paymentStatus(10000, 0), "SENT");
  assert.equal(paymentStatus(10000, 2500), "PART_PAID");
  assert.equal(paymentStatus(10000, 10000), "PAID");
  assert.equal(paymentStatus(10000, 10001), "PAID");
});

test("numbers are padded to four digits", () => {
  assert.equal(formatNumber("INV-", 7), "INV-0007");
  assert.equal(formatNumber("GRID-", 12345), "GRID-12345");
});

test("overdue is the day after the due date, and only while money's owing", () => {
  const today = new Date(2026, 10, 30, 9);
  assert.equal(isOverdue(new Date(2026, 10, 30), "SENT", today), false);
  assert.equal(isOverdue(new Date(2026, 10, 29), "SENT", today), true);
  assert.equal(isOverdue(new Date(2026, 10, 29), "PART_PAID", today), true);
  assert.equal(isOverdue(new Date(2026, 10, 29), "PAID", today), false);
  assert.equal(isOverdue(null, "SENT", today), false);
});
