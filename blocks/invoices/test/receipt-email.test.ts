import { test } from "node:test";
import assert from "node:assert/strict";
import type { InvoiceSnapshot } from "../maths.ts";
import { receiptEmail } from "../receipt-email.ts";

const snapshot = {
  number: "INV-0007",
  title: "Kitchen downlights",
  documentTitle: "Tax invoice",
  issueDate: "20 Nov 2026",
  dueDate: "4 Dec 2026",
  client: { name: "Sam Taylor", contactName: null, email: "sam@example.com", phone: null, address: null, abn: null },
  siteAddress: null,
  jobNumber: null,
  quoteNumbers: [],
  lines: [],
  totals: { subtotalExCents: 100000, taxCents: 10000, totalCents: 110000, taxByCode: [] },
  tax: { taxName: "GST", pricesIncludeTax: false, currency: "AUD", locale: "en-AU", registrationLabel: "ABN", registrationNumber: null },
  notes: null,
  paymentDetails: null,
  footerNote: null,
  preparedBy: { name: "Jo Sparky", email: "jo@example.com" },
} satisfies InvoiceSnapshot;

test("the receipt email says what was paid and when", () => {
  const email = receiptEmail(snapshot, { title: "Receipt", paidCents: 110000, paidOn: "3 Dec 2026", message: null });
  assert.equal(email.subject, "Receipt for INV-0007: Kitchen downlights");
  assert.match(email.text, /^Hi Sam Taylor,/);
  assert.match(email.text, /Tax invoice INV-0007 for Kitchen downlights is now paid in full\./);
  assert.match(email.text, /Paid: \$1,100\.00 incl\. GST/);
  assert.match(email.text, /Paid on: 3 Dec 2026/);
  assert.match(email.text, /Your receipt is attached\./);
  assert.match(email.text, /Jo Sparky$/);
});

test("the business's own message replaces the standard thank-you", () => {
  const email = receiptEmail(snapshot, { title: "Payment receipt", paidCents: 110000, paidOn: "3 Dec 2026", message: "Cheers for paying so quick!" });
  assert.equal(email.subject, "Payment receipt for INV-0007: Kitchen downlights");
  assert.match(email.text, /Cheers for paying so quick!/);
  assert.doesNotMatch(email.text, /Thanks for your payment/);
  // The amount and the attachment line are always there.
  assert.match(email.text, /Paid: \$1,100\.00/);
  assert.match(email.text, /Your payment receipt is attached\./);
});
