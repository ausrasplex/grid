import { test } from "node:test";
import assert from "node:assert/strict";
import type { InvoiceSnapshot } from "../maths.ts";
import { isReminder, sendAgainEmail, sendAgainMessage } from "../resend-email.ts";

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

const today = new Date("2026-12-10T03:00:00Z");

test("overdue and owing: a reminder", () => {
  const state = { status: "PART_PAID", dueDate: "2026-12-04", owingCents: 60000, paidCents: 50000, today, message: null, payLink: "https://pay.example/1" };
  assert.equal(isReminder(state), true);
  const email = sendAgainEmail(snapshot, state);
  assert.equal(email.subject, "Reminder: Tax invoice INV-0007 is overdue");
  assert.match(email.text, /was due on 4 Dec 2026 and hasn't been paid in full yet/);
  assert.match(email.text, /Paid so far: \$500\.00/);
  assert.match(email.text, /Still to pay: \$600\.00/);
  assert.match(email.text, /Due: 4 Dec 2026 \(overdue\)/);
  assert.match(email.text, /Pay online:\nhttps:\/\/pay\.example\/1/);
});

test("not due yet: a copy, with the person's own words", () => {
  const state = { status: "SENT", dueDate: "2026-12-20", owingCents: 110000, paidCents: 0, today, message: "As asked, here it is.", payLink: null };
  assert.equal(isReminder(state), false);
  const email = sendAgainEmail(snapshot, state);
  assert.equal(email.subject, "Tax invoice INV-0007: Kitchen downlights");
  assert.match(email.text, /As asked, here it is\./);
  assert.doesNotMatch(email.text, /Paid so far/);
  assert.equal(sendAgainMessage(snapshot, state), "Here's tax invoice INV-0007 for Kitchen downlights again.");
});

test("paid: a copy with nothing to pay", () => {
  const state = { status: "PAID", dueDate: "2026-12-04", owingCents: 0, paidCents: 110000, today, message: null, payLink: "https://pay.example/1" };
  assert.equal(isReminder(state), false);
  const email = sendAgainEmail(snapshot, state);
  assert.match(email.text, /It's paid in full: thank you\./);
  assert.doesNotMatch(email.text, /Pay online|Due:/);
});
