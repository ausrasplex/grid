import { test } from "node:test";
import assert from "node:assert/strict";
import type { InvoiceSnapshot } from "../maths.ts";
import { INVOICE_PLACEHOLDERS, RECEIPT_PLACEHOLDERS, invoiceValues, receiptValues } from "../doc/values.ts";

const snapshot: InvoiceSnapshot = {
  number: "INV-0007",
  title: "Kitchen downlights",
  documentTitle: "Tax invoice",
  issueDate: "20 Nov 2026",
  dueDate: "4 Dec 2026",
  client: { name: "Sam Taylor", contactName: null, businessName: "Taylor Homes", email: "sam@example.com", phone: null, address: null, abn: "98 765 432 109" },
  siteAddress: "4 Rose St, Fitzroy VIC 3065",
  jobNumber: "J-1042",
  quoteNumbers: ["Q-1040", "Q-1040-V1"],
  lines: [],
  totals: { subtotalExCents: 100000, taxCents: 10000, totalCents: 110000, taxByCode: [{ label: "GST", rate: 0.1, taxCents: 10000 }] },
  tax: { taxName: "GST", pricesIncludeTax: false, currency: "AUD", locale: "en-AU", registrationLabel: "ABN", registrationNumber: "12 345 678 901" },
  notes: null,
  paymentDetails: "BSB 063-000",
  footerNote: null,
  preparedBy: { name: "Jo Sparky", email: "jo@example.com" },
};

test("an invoice's placeholders come from its frozen snapshot", () => {
  const values = invoiceValues({ snapshot, draft: false });
  assert.equal(values.document_title, "Tax invoice");
  assert.equal(values.invoice_number, "INV-0007");
  assert.equal(values.invoice_quote_numbers, "Q-1040, Q-1040-V1");
  assert.equal(values.client_first_name, "Sam");
  assert.equal(values.company_registration, "ABN 12 345 678 901");
  assert.deepEqual(values.invoice_total, { kind: "money", cents: 110000, currency: "AUD", locale: "en-AU" });
  assert.equal(values.invoice_notes, null);
  assert.equal((values.invoice_due_date as { kind: string }).kind, "date");
});

test("a draft has no number yet, so it says Draft", () => {
  assert.equal(invoiceValues({ snapshot: { ...snapshot, number: null }, draft: true }).invoice_number, "Draft");
});

test("a receipt's placeholders add what was paid", () => {
  const values = receiptValues({
    snapshot,
    receipt: { title: "Receipt", paidOn: "3 Dec 2026", paidCents: 110000, payments: [{ paidOn: "3 Dec 2026", method: "Card", reference: null, amountCents: 110000 }] },
  });
  assert.equal(values.document_title, "Receipt");
  assert.equal(values.invoice_document_title, "Tax invoice");
  assert.deepEqual(values.receipt_owing, { kind: "money", cents: 0, currency: "AUD", locale: "en-AU" });
  assert.equal(values.receipt_payment_count, "1");
});

test("every value has a placeholder the editor lists, and every placeholder has a value", () => {
  const business = new Set(["company_abn", "company_registration_label", "company_registration"]);
  for (const [placeholders, values] of [
    [INVOICE_PLACEHOLDERS, invoiceValues({ snapshot, draft: false })],
    [RECEIPT_PLACEHOLDERS, receiptValues({ snapshot, receipt: { title: "Receipt", paidOn: "3 Dec 2026", paidCents: 110000, payments: [] } })],
  ] as const) {
    const listed = new Set(placeholders.map((placeholder) => placeholder.name));
    for (const name of Object.keys(values)) if (!business.has(name)) assert.ok(listed.has(name), `${name} isn't listed`);
    for (const name of listed) assert.ok(name in values, `${name} has no value`);
  }
});
