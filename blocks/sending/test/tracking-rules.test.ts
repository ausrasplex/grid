import { test } from "node:test";
import assert from "node:assert/strict";
import { PICTURE, htmlFromText, isRepeat, linksIn, safeLink } from "../tracking-rules.ts";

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
