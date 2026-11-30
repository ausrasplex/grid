import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPrice, holdReading, isPrivateAddress, parsePrice, siteName } from "../price-reading.ts";

test("prices are read out of the ways shops write them", () => {
  assert.equal(parsePrice("$1,299.00"), 1299);
  assert.equal(parsePrice("AU$ 1 299.95"), 1299.95);
  assert.equal(parsePrice(349), 349);
  assert.equal(parsePrice("Call for price"), null);
  assert.equal(parsePrice(0), null);
});

test("JSON-LD is read first, with the lowest offer and whether it's in stock", () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Product",
    name: "18V 5.0Ah battery twin pack",
    offers: [
      { "@type": "Offer", price: "289.00", priceCurrency: "AUD", availability: "https://schema.org/InStock" },
      { "@type": "Offer", price: "259.00", priceCurrency: "AUD", availability: "https://schema.org/InStock" },
    ],
  })}</script></head><body></body></html>`;
  assert.deepEqual(extractPrice(html), { ok: true, reading: { price: 259, currency: "AUD", inStock: true, via: "json-ld" } });
});

test("meta tags and microdata are tried next", () => {
  const meta = `<html><head><meta property="product:price:amount" content="99.50"><meta property="product:price:currency" content="aud"></head></html>`;
  assert.deepEqual(extractPrice(meta), { ok: true, reading: { price: 99.5, currency: "AUD", inStock: null, via: "meta" } });
  const microdata = `<div itemscope><span itemprop="price" content="45.00">$45</span><link itemprop="availability" href="https://schema.org/OutOfStock"></div>`;
  assert.deepEqual(extractPrice(microdata), { ok: true, reading: { price: 45, currency: "AUD", inStock: false, via: "microdata" } });
});

test("the worker's own selector wins, and a page with no price says why", () => {
  const html = `<div class="price-now">$129.00</div><meta property="og:price:amount" content="149">`;
  assert.deepEqual(extractPrice(html, ".price-now"), { ok: true, reading: { price: 129, currency: "AUD", inStock: null, via: "selector" } });
  assert.equal(extractPrice("<p>Nothing here</p>").ok, false);
  const blocked = extractPrice("<html><head><title>Just a moment...</title></head></html>");
  assert.equal(blocked.ok === false && blocked.error, "Blocked by the site's bot check: it wants a real browser.");
});

test("the server is never pointed at the local network", () => {
  assert.equal(isPrivateAddress("192.168.1.20"), true);
  assert.equal(isPrivateAddress("10.0.0.5"), true);
  assert.equal(isPrivateAddress("127.0.0.1"), true);
  assert.equal(isPrivateAddress("::1"), true);
  assert.equal(isPrivateAddress("::ffff:172.20.0.1"), true);
  assert.equal(isPrivateAddress("203.2.218.214"), false);
});

test("a big jump is held for one more check", () => {
  assert.equal(holdReading(100, null, null), false);
  assert.equal(holdReading(30, 100, null), true);
  assert.equal(holdReading(30.4, 100, 30), false);
  assert.equal(holdReading(80, 100, null), false);
  assert.equal(siteName("https://www.middys.com.au/battery"), "middys.com.au");
});
