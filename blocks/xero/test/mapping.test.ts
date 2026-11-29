import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { chunks, contactNameFilter, defaultTaxType, jwtClaims, stateFromXero, webhookSignatureMatches, xeroDay, xeroErrorMessage, xeroInvoiceBody, type InvoiceForXero } from "../mapping.ts";

const invoice: InvoiceForXero = {
  number: "GRID-0012",
  sendWith: "GRID_COPY_XERO",
  issueDate: "2026-11-30",
  dueDate: "2026-12-14",
  pricesIncludeTax: false,
  reference: "Job 1042 · Switchboard upgrade",
  lines: [
    { description: "Switchboard upgrade", qty: 1, unitCents: 185000, taxCodeId: "gst", taxRate: 0.1 },
    { description: "Permit fee", qty: 1, unitCents: 12050, taxCodeId: "free", taxRate: 0 },
    { description: "Old rate", qty: 2.5, unitCents: 9000, taxCodeId: null, taxRate: 0.1 },
  ],
};

test("the copy in Xero is approved and keeps Grid's number", () => {
  const body = xeroInvoiceBody(invoice, { contactId: "c-1", accountCode: "200", taxTypes: { gst: "OUTPUT", free: "EXEMPTOUTPUT" } });
  assert.equal(body.Type, "ACCREC");
  assert.equal(body.Status, "AUTHORISED");
  assert.equal(body.InvoiceNumber, "GRID-0012");
  assert.equal(body.LineAmountTypes, "Exclusive");
  assert.equal(body.DueDate, "2026-12-14");
  assert.deepEqual(body.Contact, { ContactID: "c-1" });
  assert.deepEqual(
    body.LineItems.map((line) => [line.UnitAmount, line.Quantity, line.TaxType, line.AccountCode]),
    [
      [1850, 1, "OUTPUT", "200"],
      [120.5, 1, "EXEMPTOUTPUT", "200"],
      [90, 2.5, "OUTPUT", "200"],
    ],
  );
});

test("Send with Xero leaves the number to Xero", () => {
  const body = xeroInvoiceBody({ ...invoice, sendWith: "XERO", number: null, dueDate: null, pricesIncludeTax: true }, { contactId: "c-1", accountCode: "200", taxTypes: {} });
  assert.equal("InvoiceNumber" in body, false);
  assert.equal(body.LineAmountTypes, "Inclusive");
  assert.equal(body.DueDate, "2026-11-30");
});

test("matched tax rates win over the defaults", () => {
  assert.equal(defaultTaxType(0.1), "OUTPUT");
  assert.equal(defaultTaxType(0), "EXEMPTOUTPUT");
  const body = xeroInvoiceBody(invoice, { contactId: "c", accountCode: "260", taxTypes: { gst: "TAX001" } });
  assert.equal(body.LineItems[0]!.TaxType, "TAX001");
  assert.equal(body.LineItems[0]!.AccountCode, "260");
});

test("Xero's dates come in two shapes", () => {
  assert.equal(xeroDay("2026-11-30T00:00:00"), "2026-11-30");
  assert.equal(xeroDay("/Date(1764460800000+0000)/"), "2025-11-30");
  assert.equal(xeroDay(null), null);
});

test("payments, part payments and voids come back from Xero", () => {
  const part = stateFromXero({
    InvoiceID: "x",
    Status: "AUTHORISED",
    Payments: [
      { PaymentID: "p1", Date: "2026-12-01T00:00:00", Amount: 500, Reference: "GRID-0012" },
      { PaymentID: "p2", Date: "2026-12-02T00:00:00", Amount: 20, Status: "DELETED" },
    ],
  });
  assert.equal(part.paidInFull, false);
  assert.equal(part.voided, false);
  assert.deepEqual(part.payments, [{ externalId: "p1", amountCents: 50000, paidOn: "2026-12-01", reference: "GRID-0012" }]);
  assert.equal(stateFromXero({ InvoiceID: "x", Status: "PAID" }).paidInFull, true);
  assert.equal(stateFromXero({ InvoiceID: "x", Status: "VOIDED" }).voided, true);
});

test("a contact's name is safe in Xero's filter", () => {
  assert.equal(contactNameFilter('Sam "Sparky" Lee'), 'Name=="Sam \\"Sparky\\" Lee"');
});

test("Xero's reasons for saying no read as they are", () => {
  assert.equal(xeroErrorMessage({ Elements: [{ ValidationErrors: [{ Message: "Account code '999' is not a valid code." }] }] }, 400), "Account code '999' is not a valid code.");
  assert.equal(xeroErrorMessage({ Detail: "TokenExpired" }, 401), "TokenExpired");
  assert.equal(xeroErrorMessage(null, 503), "Xero said no (503)");
});

test("only Xero's own signature lets a webhook in", () => {
  const raw = new TextEncoder().encode('{"events":[],"firstEventSequence":0}');
  const key = "webhook-key";
  const signature = createHmac("sha256", key).update(raw).digest("base64");
  assert.equal(webhookSignatureMatches(raw, signature, key), true);
  assert.equal(webhookSignatureMatches(raw, signature, "another-key"), false);
  assert.equal(webhookSignatureMatches(new TextEncoder().encode('{"events":[ ],"firstEventSequence":0}'), signature, key), false);
  assert.equal(webhookSignatureMatches(raw, undefined, key), false);
});

test("the sign-in's id is read from Xero's token", () => {
  const token = ["x", Buffer.from(JSON.stringify({ authentication_event_id: "abc" })).toString("base64url"), "y"].join(".");
  assert.equal(jwtClaims(token).authentication_event_id, "abc");
  assert.deepEqual(jwtClaims("nonsense"), {});
});

test("many invoices are asked about in groups", () => {
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
