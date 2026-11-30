// Reading a price off a shop's product page (ported from Docket's
// lib/price-fetch.ts, docs/worker-assets-block.md "Price tracking"), with a
// plain web request and no browser, in this order:
//   1. the worker's own CSS selector, when they've set one for the page
//   2. JSON-LD (schema.org Product → offers), which most big shops publish for Google Shopping
//   3. price meta tags (product:price:amount, og:price:amount)
//   4. microdata (itemprop="price")
// Sites that build the price with JavaScript, or that block automated
// requests, fail with a reason the price card shows. The reading itself is
// plain functions, tested; fetching the page is fetchPrice at the bottom.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import * as cheerio from "cheerio";

export type Reading = { price: number; currency: string; inStock: boolean | null; via: "selector" | "json-ld" | "meta" | "microdata" };
export type FetchResult = { ok: true; reading: Reading } | { ok: false; error: string };

type Found = { price: number; currency: string | null; inStock: boolean | null };

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-AU,en;q=0.9",
};

/** True for addresses on this machine or the local network: the server must never be pointed at those. */
export function isPrivateAddress(address: string) {
  const plain = address.startsWith("::ffff:") ? address.slice(7) : address;
  if (isIP(plain) === 4) {
    const [first, second] = plain.split(".").map(Number) as [number, number];
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 100 && second >= 64 && second <= 127) ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      first >= 224
    );
  }
  const lower = plain.toLowerCase();
  return lower === "::" || lower === "::1" || ["fc", "fd", "fe8", "fe9", "fea", "feb"].some((prefix) => lower.startsWith(prefix));
}

/** Why an address can't be checked, or null when it's a public web page. */
async function addressProblem(url: URL) {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "Only http and https addresses can be checked.";
  if (url.username || url.password) return "The address can't include a login.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  try {
    const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!addresses.length) return "The site's address doesn't exist.";
    if (addresses.some((entry) => isPrivateAddress(entry.address))) return "That address is on a private network, so it isn't checked.";
  } catch {
    return "The site's address doesn't exist.";
  }
  return null;
}

async function readCapped(response: Response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      break; // the price is near the top of the page; what's read so far is enough
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const STATUS_REASONS: Record<number, string> = {
  401: "The site wants a login (401).",
  403: "Blocked by the site (403): it refuses automated requests.",
  404: "Page not found (404): the product may have been removed.",
  410: "Page removed (410).",
  429: "The site asked to slow down (429); it'll be tried again later.",
  503: "The site is unavailable or blocking automated requests (503).",
};

/** Fetches a product page, following redirects, each checked to be a public address. */
async function fetchPage(address: string): Promise<{ ok: true; html: string } | { ok: false; error: string }> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { ok: false, error: "That isn't a web address." };
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const problem = await addressProblem(url);
    if (problem) return { ok: false, error: problem };
    let response: Response;
    try {
      response = await fetch(url, { headers: HEADERS, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      return { ok: false, error: name === "TimeoutError" ? "The site took too long to answer." : "Couldn't reach the site." };
    }
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) return { ok: false, error: STATUS_REASONS[response.status] ?? `The site answered with an error (${response.status}).` };
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !/html|xml/i.test(contentType)) return { ok: false, error: "That address isn't a web page." };
    return { ok: true, html: await readCapped(response) };
  }
  return { ok: false, error: "The site redirected too many times." };
}

/** "$1,299.00", "1299", "AU$ 1 299.95" → 1299 / 1299.95; null when there's no price-like number. */
export function parsePrice(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null;
  if (typeof value !== "string") return null;
  const match = value.replace(/ /g, " ").match(/\d{1,3}(?:[, ]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/);
  if (!match) return null;
  const amount = Number(match[0].replace(/[, ]/g, ""));
  return Number.isFinite(amount) && amount > 0 && amount < 1e9 ? Math.round(amount * 100) / 100 : null;
}

const schemaTypes = (node: Record<string, unknown>) => [node["@type"]].flat().map((type) => String(type ?? "").replace(/^.*[/#]/, ""));

function stockFrom(value: unknown): boolean | null {
  const letters = String(value ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!letters) return null;
  if (/instock|limitedavailability|onlineonly|instoreonly|presale|preorder/.test(letters)) return true;
  if (/outofstock|soldout|discontinued/.test(letters)) return false;
  return null;
}

/** The lowest offer price on a schema.org Product (an Offer, an AggregateOffer, or a list of them). */
function offerPrice(offers: unknown): Found | null {
  const list = [offers].flat().filter((offer): offer is Record<string, unknown> => !!offer && typeof offer === "object");
  let best: Found | null = null;
  for (const offer of list) {
    const specification = [offer.priceSpecification].flat().find((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object");
    const price = parsePrice(offer.price) ?? parsePrice(offer.lowPrice) ?? parsePrice(specification?.price);
    const nested = offer.offers ? offerPrice(offer.offers) : null;
    const candidate: Found | null = price != null ? { price, currency: (offer.priceCurrency ?? specification?.priceCurrency ?? null) as string | null, inStock: stockFrom(offer.availability) } : nested;
    if (candidate && (!best || candidate.price < best.price)) best = candidate;
  }
  return best;
}

function fromJsonLd(page: cheerio.CheerioAPI): Found | null {
  const found: Found[] = [];
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 8) return;
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, depth + 1));
      return;
    }
    const record = node as Record<string, unknown>;
    if (schemaTypes(record).some((type) => type === "Product" || type === "ProductGroup" || type === "IndividualProduct") && record.offers) {
      const price = offerPrice(record.offers);
      if (price) found.push(price);
    }
    for (const key of ["@graph", "hasVariant", "mainEntity", "itemListElement", "item"]) if (record[key]) visit(record[key], depth + 1);
  };
  page('script[type="application/ld+json"]').each((_, element) => {
    const raw = page(element).text().trim().replace(/^<!\[CDATA\[|\]\]>$/g, "");
    try {
      visit(JSON.parse(raw), 0);
    } catch {
      // some sites publish broken JSON-LD; the other ways still get a go
    }
  });
  // a page about one product lists it first; variants (hasVariant) can follow, so take the first found
  return found[0] ?? null;
}

function fromMeta(page: cheerio.CheerioAPI): Found | null {
  const meta = (names: string[]) => {
    for (const name of names) {
      const content = page(`meta[property="${name}"], meta[name="${name}"], meta[itemprop="${name}"]`).first().attr("content");
      if (content) return content;
    }
    return null;
  };
  const price = parsePrice(meta(["product:price:amount", "og:price:amount", "product:sale_price:amount"]));
  if (price == null) return null;
  return { price, currency: meta(["product:price:currency", "og:price:currency"]), inStock: stockFrom(meta(["product:availability", "og:availability"])) };
}

function fromMicrodata(page: cheerio.CheerioAPI): Found | null {
  const element = page('[itemprop="price"]').first();
  if (!element.length) return null;
  const price = parsePrice(element.attr("content") ?? element.text());
  if (price == null) return null;
  const currency = page('[itemprop="priceCurrency"]').first();
  const availability = page('[itemprop="availability"]').first();
  return { price, currency: currency.attr("content") ?? (currency.text().trim() || null), inStock: stockFrom(availability.attr("href") ?? availability.attr("content")) };
}

function fromSelector(page: cheerio.CheerioAPI, selector: string): Found | null | "bad" {
  let element;
  try {
    element = page(selector).first();
  } catch {
    return "bad";
  }
  if (!element.length) return null;
  const price = parsePrice(element.attr("content") ?? element.text());
  return price == null ? null : { price, currency: null, inStock: null };
}

/** Reads a price from a page's HTML. */
export function extractPrice(html: string, selector?: string | null): FetchResult {
  const page = cheerio.load(html);
  const ownSelector = selector?.trim();
  if (ownSelector) {
    const found = fromSelector(page, ownSelector);
    if (found === "bad") return { ok: false, error: "The CSS selector isn't valid." };
    if (found) return { ok: true, reading: { ...found, currency: "AUD", via: "selector" } };
  }
  const tries: [Reading["via"], Found | null][] = [
    ["json-ld", fromJsonLd(page)],
    ["meta", fromMeta(page)],
    ["microdata", fromMicrodata(page)],
  ];
  for (const [via, found] of tries) {
    if (found) return { ok: true, reading: { price: found.price, currency: (found.currency || "AUD").toUpperCase().slice(0, 3), inStock: found.inStock, via } };
  }
  if (ownSelector) return { ok: false, error: "The CSS selector didn't match a price on the page." };
  // bot-check pages (Cloudflare, Imperva, PerimeterX, Akamai); the title can be inside <noscript>, so the raw page is searched
  if (/<title>[^<]*(just a moment|attention required|access denied|captcha|are you a robot|pardon our interruption)|_Incapsula_Resource|px-captcha|cf-chl-|challenge-platform/i.test(html.slice(0, 200_000))) {
    return { ok: false, error: "Blocked by the site's bot check: it wants a real browser." };
  }
  return { ok: false, error: "No price found on the page. It may be loaded by JavaScript; try a CSS selector, or another shop." };
}

/** Fetches a product page and reads its price. Never throws. */
export async function fetchPrice(address: string, selector?: string | null): Promise<FetchResult> {
  try {
    const page = await fetchPage(address);
    if (!page.ok) return page;
    return extractPrice(page.html, selector);
  } catch (error) {
    return { ok: false, error: `Couldn't read the page: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** "middys.com.au" for a page with no label of its own. */
export function siteName(address: string) {
  try {
    return new URL(address).hostname.replace(/^www\./, "");
  } catch {
    return address;
  }
}

/**
 * Whether a new reading is a big jump from the last price (under 40% of it,
 * or over 2.5 times): held for one more check, since a sale is real twice
 * and a wrong number read usually isn't. Confirmed when the next reading is
 * within 2% of the held one.
 */
export function holdReading(price: number, lastPrice: number | null, heldPrice: number | null): boolean {
  const isJump = lastPrice != null && (price < lastPrice * 0.4 || price > lastPrice * 2.5);
  const confirmed = heldPrice != null && Math.abs(price - heldPrice) <= heldPrice * 0.02;
  return isJump && !confirmed;
}
