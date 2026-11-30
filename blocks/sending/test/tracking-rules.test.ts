import { test } from "node:test";
import assert from "node:assert/strict";
import { PICTURE, checkerNetwork, checkerReason, htmlFromText, isRepeat, linksIn, safeLink } from "../tracking-rules.ts";

const addresses = {
  linkAddress: (index: number) => `https://grid.example.com/api/public/sending/l/token/${index}`,
  pictureAddress: "https://grid.example.com/api/public/sending/o/token",
};

test("finds each link once, in order, without the full stop on the end", () => {
  const text = "View it here: https://grid.example.com/q/abc123.\nOr again (https://grid.example.com/q/abc123), and https://xero.com/pay?id=1&x=2";
  assert.deepEqual(linksIn(text), ["https://grid.example.com/q/abc123", "https://xero.com/pay?id=1&x=2"]);
});

test("no links, none found", () => {
  assert.deepEqual(linksIn("Your code is:\n\n    123456\n"), []);
});

test("the HTML keeps the words and spacing, escapes them, and sends links through Grid", () => {
  const html = htmlFromText("Hi <Jane> & co,\n\n    123456\n\nOpen https://grid.example.com/q/abc.\nThanks", addresses);
  assert.match(html, /Hi &lt;Jane&gt; &amp; co,\n\n {4}123456/);
  assert.match(html, /<a href="https:\/\/grid\.example\.com\/api\/public\/sending\/l\/token\/0"[^>]*>https:\/\/grid\.example\.com\/q\/abc<\/a>\.\nThanks/);
  assert.match(html, /white-space:pre-wrap/);
  assert.match(html, /<img src="https:\/\/grid\.example\.com\/api\/public\/sending\/o\/token" width="1" height="1"/);
  // The real address never goes in the HTML's links.
  assert.doesNotMatch(html, /href="https:\/\/grid\.example\.com\/q\//);
});

test("a link that starts another longer link still goes to the right one", () => {
  const html = htmlFromText("https://a.example.com/x/y and https://a.example.com/x", addresses);
  assert.match(html, /token\/0"[^>]*>https:\/\/a\.example\.com\/x\/y<\/a> and <a href="[^"]*token\/1"[^>]*>https:\/\/a\.example\.com\/x<\/a>/);
});

test("the same device again within ten minutes is the same open", () => {
  const first = { at: new Date("2026-12-01T09:00:00Z"), ip: "1.2.3.4", userAgent: "Mail" };
  assert.equal(isRepeat(null, first), false);
  assert.equal(isRepeat(first, { ...first, at: new Date("2026-12-01T09:05:00Z") }), true);
  assert.equal(isRepeat(first, { ...first, at: new Date("2026-12-01T09:11:00Z") }), false);
  assert.equal(isRepeat(first, { ...first, ip: "5.6.7.8", at: new Date("2026-12-01T09:01:00Z") }), false);
  assert.equal(isRepeat(first, { ...first, userAgent: "Chrome", at: new Date("2026-12-01T09:01:00Z") }), false);
});

test("only web links are ever opened", () => {
  assert.equal(safeLink("https://grid.example.com/q/abc"), "https://grid.example.com/q/abc");
  assert.equal(safeLink("javascript:alert(1)"), null);
  assert.equal(safeLink("not a link"), null);
  assert.equal(safeLink(undefined), null);
});

test("the picture is a GIF", () => {
  assert.equal(new TextDecoder().decode(PICTURE.slice(0, 6)), "GIF89a");
});

const phone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const sentAt = new Date("2026-12-01T09:00:00Z");
const later = new Date("2026-12-01T11:30:00Z");

test("a person on their phone a while later is the client", () => {
  assert.equal(checkerReason({ at: later, sentAt, userAgent: phone, hostname: "cpe-1-2-3-4.nbn.example.net.au", otherLinkClicks: [] }), null);
  assert.equal(checkerReason({ at: later, sentAt, userAgent: phone, hostname: null, otherLinkClicks: [] }), null);
});

test("link checkers are marked, with the reason", () => {
  assert.equal(checkerReason({ at: later, sentAt, userAgent: null, hostname: null, otherLinkClicks: [] }), "Not a normal phone or computer browser");
  assert.equal(checkerReason({ at: later, sentAt, userAgent: "python-requests/2.31", hostname: null, otherLinkClicks: [] }), "Not a normal phone or computer browser");
  assert.equal(checkerReason({ at: later, sentAt, userAgent: phone, hostname: "mail-sy4aus01on2101.outbound.protection.outlook.com.", otherLinkClicks: [] }), "From Microsoft's network, not the client's");
  assert.equal(checkerReason({ at: later, sentAt, userAgent: phone, hostname: "us-smtp-inbound-1.mimecast.com", otherLinkClicks: [] }), "From Mimecast's network, not the client's");
  assert.equal(checkerReason({ at: new Date("2026-12-01T09:00:20Z"), sentAt, userAgent: phone, hostname: null, otherLinkClicks: [] }), "Clicked within a minute of sending");
  assert.equal(checkerReason({ at: later, sentAt, userAgent: phone, hostname: null, otherLinkClicks: [new Date(later.getTime() + 500)] }), "Every link clicked at once");
});

test("a name only counts when it ends with the network", () => {
  assert.equal(checkerNetwork("google.com.evil.example"), null);
  assert.equal(checkerNetwork("rate-limited-proxy-66-249-84-1.google.com"), "Google");
});
