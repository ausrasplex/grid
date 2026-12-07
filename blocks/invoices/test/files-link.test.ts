import { test } from "node:test";
import assert from "node:assert/strict";
import { addRecipient, cookieName, cookieRecipient, cookieValue, filesLinkEmailLines, linkEndsAt, maskEmail } from "../files-link-rules.ts";
import { attachmentFileName } from "../attachment-names.ts";

test("addresses are partly hidden", () => {
  assert.equal(maskEmail("jordan@hammondbuilders.com.au"), "j•••n@hammondbuilders.com.au");
  assert.equal(maskEmail("jo@example.com"), "j•••@example.com");
});

test("codes only go to addresses the invoice went to, each once", () => {
  let list = addRecipient([], "sam@example.com");
  list = addRecipient(list, "SAM@example.com");
  list = addRecipient(list, " accounts@example.com ");
  list = addRecipient(list, null);
  list = addRecipient(list, "not an address");
  assert.deepEqual(list, ["sam@example.com", "accounts@example.com"]);
});

test("a paid invoice's link stops the set days after the last payment", () => {
  const lastPaidOn = new Date(2026, 11, 1);
  const ends = linkEndsAt({ status: "PAID", lastPaidOn, daysAfterPaid: 90 })!;
  assert.equal(Math.round((ends.getTime() - lastPaidOn.getTime()) / 86_400_000), 91, "the whole 90th day counts");
  assert.equal(linkEndsAt({ status: "PART_PAID", lastPaidOn, daysAfterPaid: 90 }), null, "not paid in full: keeps working");
  assert.equal(linkEndsAt({ status: "SENT", lastPaidOn: null, daysAfterPaid: 90 }), null);
  assert.equal(linkEndsAt({ status: "PAID", lastPaidOn, daysAfterPaid: null }), null, "Always");
});

test("the remember-this-device cookie says which address, and can't be made up", () => {
  const token = "a".repeat(43);
  const secret = "secret-one";
  const value = cookieValue(token, secret, 1);
  assert.equal(cookieRecipient(token, secret, value), 1);
  assert.equal(cookieRecipient(token, "a new link's secret", value), null, "a new link signs everyone out");
  assert.equal(cookieRecipient("b".repeat(43), secret, value), null);
  assert.equal(cookieRecipient(token, secret, value.replace(/^1\./, "0.")), null, "can't swap to another address");
  assert.equal(cookieRecipient(token, secret, undefined), null);
  assert.equal(cookieRecipient(token, secret, "rubbish"), null);
  assert.match(cookieName("f".repeat(64)), /^grid-invoice-f{16}$/);
});

test("the email says what's there and how to open it", () => {
  const lines = filesLinkEmailLines("https://grid.example.com/i/abc", 6);
  assert.ok(lines.includes("Photos and files for this job (6):"));
  assert.ok(lines.includes("https://grid.example.com/i/abc"));
});

test("attachment names are tidy and never the same twice", () => {
  const taken = new Set<string>();
  assert.equal(attachmentFileName("Before: switchboard 2026-12-03", "jpg", taken), "Before switchboard 2026-12-03.jpg");
  assert.equal(attachmentFileName("Before: switchboard 2026-12-03", "jpg", taken), "Before switchboard 2026-12-03 (2).jpg");
  assert.equal(attachmentFileName("Q-1040 Kitchen rewire.pdf", "pdf", taken), "Q-1040 Kitchen rewire.pdf");
  assert.equal(attachmentFileName("a/b\\c", "pdf", taken), "a b c.pdf");
  assert.equal(attachmentFileName("   ", "pdf", taken), "File.pdf");
});
