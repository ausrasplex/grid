import { test } from "node:test";
import assert from "node:assert/strict";
import { fillText } from "../../templates/placeholders.ts";
import { quoteValues } from "../doc/values.ts";
import type { QuoteSnapshot } from "../snapshot.ts";

const snapshot: QuoteSnapshot = {
  number: "Q-1001",
  revision: "B",
  title: "Switchboard upgrade",
  date: "3 Dec 2026",
  validUntil: "2 Jan 2027",
  client: { name: "Sam Lee", contactName: null, role: "Project Manager", businessName: "Lee Builders", email: "sam@example.com", phone: null, address: null, abn: null },
  siteAddress: "12 Smith St, Brunswick VIC 3056",
  clientView: "LUMP",
  intro: null,
  terms: null,
  lines: [
    { section: null, description: "Board", qty: 1, unit: "each", unitCents: 100000, amountCents: 100000, taxLabel: "GST", taxRate: 0.1, optional: false },
    { section: null, description: "Extra", qty: 1, unit: "each", unitCents: 20000, amountCents: 20000, taxLabel: "GST", taxRate: 0.1, optional: true },
  ],
  totals: { subtotalExCents: 100000, taxCents: 10000, totalCents: 110000, optionsIncCents: 22000, taxByCode: [{ label: "GST", rate: 0.1, taxCents: 10000 }] },
  tax: { taxName: "GST", pricesIncludeTax: false, rounding: "LINE", currency: "AUD", locale: "en-AU", registrationLabel: "ABN", registrationNumber: "12 345 678 901", documentTitle: "Quote" },
  preparedBy: { name: "Jamie Spark", email: "jamie@example.com" },
  acceptOnline: true,
};

test("quote placeholders come from the snapshot", () => {
  const values = quoteValues({ snapshot, draft: false, businessEmail: "office@sparks.com.au", businessPhone: "0400 123 456" });
  assert.equal(fillText("{document_title} {quote_reference}", values), "Quote Q-1001 Rev B");
  assert.equal(fillText('{quote_date|date:"d MMMM yyyy"}', values), "3 December 2026");
  assert.equal(fillText("{quote_total} incl. {tax_name}", values), "$1,100.00 incl. GST");
  assert.equal(fillText("Hi {client_first_name|there}", values), "Hi Sam");
  assert.equal(fillText("{quote_lines_heading}", values), "Scope");
  assert.equal(fillText("{company_registration}", values), "ABN 12 345 678 901");
  assert.match(fillText("{quote_accept_instructions}", values), /^Use the link in the email to accept and sign online, or reply to office@sparks\.com\.au quoting Q-1001 or call 0400 123 456\./);
});

test("once accepted, the total takes in the chosen extras", () => {
  const values = quoteValues({ snapshot, draft: false, accepted: { signerName: "Sam Lee", signerTitle: null, signerCompany: null, signatureDataUrl: "", signedAt: new Date(2026, 11, 5), chosen: [1] } });
  assert.equal(fillText("{quote_total}", values), "$1,320.00");
  assert.equal(fillText("{document_title}", values), "Quote · Accepted");
  assert.equal(fillText("{signed_by_name} on {signed_date}", values), "Sam Lee on 5 Dec 2026");
});
