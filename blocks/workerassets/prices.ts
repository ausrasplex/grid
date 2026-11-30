// Price tracking on a worker's own tools (ported from Docket's
// lib/prices.ts, docs/worker-assets-block.md): each tool can have shop pages
// that Grid checks about once a week, so a worker sees when the batteries
// and blades they use go on sale. A check adds a history row only when the
// price changes, so the history stays small; the lowest and highest prices
// are read from those rows. A big jump is held until the next check
// confirms it. The tool's replacement value can follow the cheapest price.
// The checks run in the background job "workerassets.prices" every 30
// minutes, a few pages at a time with a pause between, so no shop gets a burst.

import "server-only";
import { notFound, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { fetchPrice, holdReading, siteName } from "./price-reading";
import { BLOCK_ID, ownAsset } from "./service";
import type { PriceSourceInput } from "./validation";

const DAY_MS = 86_400_000;
/** How often each page is checked. */
const CHECK_EVERY_DAYS = 7;

const amount = (value: { toString(): string } | null | undefined) => (value == null ? null : Number(value.toString()));

export interface PricePoint {
  price: number;
  inStock: boolean | null;
  at: Date;
}

export interface PriceSourceView {
  id: string;
  url: string;
  /** "Middy's", or the site's name. */
  store: string;
  label: string | null;
  selector: string | null;
  latest: number | null;
  latestAt: Date | null;
  lastCheckedAt: Date | null;
  error: string | null;
  /** A big jump waiting for the next check to confirm it. */
  held: number | null;
  low: { price: number; at: Date } | null;
  high: { price: number; at: Date } | null;
  history: PricePoint[];
}

/** The tool's shop pages, cheapest first, and the cheapest current price across them. */
export async function pricesFor(ctx: RequestContext, assetId: string): Promise<{ sources: PriceSourceView[]; cheapest: number | null }> {
  await ownAsset(db, ctx, assetId);
  const rows = await db.workerAssetPriceSource.findMany({ where: { assetId }, include: { checks: { orderBy: { checkedAt: "asc" } } }, orderBy: { createdAt: "asc" } });
  const sources = rows.map((row): PriceSourceView => {
    const history = row.checks.map((check) => ({ price: amount(check.price)!, inStock: check.inStock, at: check.checkedAt }));
    let low: PriceSourceView["low"] = null;
    let high: PriceSourceView["high"] = null;
    for (const point of history) {
      if (!low || point.price < low.price) low = { price: point.price, at: point.at };
      if (!high || point.price > high.price) high = { price: point.price, at: point.at };
    }
    return {
      id: row.id,
      url: row.url,
      store: row.label || siteName(row.url),
      label: row.label,
      selector: row.selector,
      latest: amount(row.lastPrice),
      latestAt: row.lastOkAt,
      lastCheckedAt: row.lastCheckedAt,
      error: row.lastError,
      held: amount(row.pendingPrice),
      low,
      high,
      history,
    };
  });
  sources.sort((first, second) => (first.latest ?? Infinity) - (second.latest ?? Infinity));
  const prices = sources.map((source) => source.latest).filter((price): price is number => price != null);
  return { sources, cheapest: prices.length ? Math.min(...prices) : null };
}

/** For a tool whose replacement value follows its shops: the cheapest current price. Left alone when no shop has one. */
export async function syncReplacement(assetId: string) {
  const asset = await db.workerAsset.findUnique({ where: { id: assetId }, select: { replacementFromPrices: true, replacementValue: true } });
  if (!asset?.replacementFromPrices) return;
  const cheapest = await db.workerAssetPriceSource.aggregate({ where: { assetId, lastPrice: { not: null } }, _min: { lastPrice: true } });
  const price = cheapest._min.lastPrice;
  if (price != null && price.toString() !== asset.replacementValue?.toString()) await db.workerAsset.update({ where: { id: assetId }, data: { replacementValue: price } });
}

export type CheckOutcome = { ok: true; price: number; held: boolean; changed: boolean } | { ok: false; error: string };

/** Checks one shop page now and records what it found. Never throws. */
export async function checkSource(id: string): Promise<CheckOutcome> {
  const source = await db.workerAssetPriceSource.findUnique({ where: { id }, select: { id: true, assetId: true, url: true, selector: true, lastPrice: true, pendingPrice: true, failingSince: true } });
  if (!source) return { ok: false, error: "That shop page isn't there any more." };
  const now = new Date();
  const result = await fetchPrice(source.url, source.selector);
  if (!result.ok) {
    await db.workerAssetPriceSource.update({ where: { id }, data: { lastCheckedAt: now, lastError: result.error, failingSince: source.failingSince ?? now } });
    return result;
  }
  const price = result.reading.price;
  if (holdReading(price, amount(source.lastPrice), amount(source.pendingPrice))) {
    await db.workerAssetPriceSource.update({ where: { id }, data: { lastCheckedAt: now, lastError: null, failingSince: null, pendingPrice: price } });
    return { ok: true, price, held: true, changed: false };
  }
  const latest = await db.workerAssetPriceCheck.findFirst({ where: { sourceId: id }, orderBy: { checkedAt: "desc" }, select: { price: true } });
  const changed = !latest || amount(latest.price) !== price;
  await db.$transaction([
    ...(changed ? [db.workerAssetPriceCheck.create({ data: { sourceId: id, price, currency: result.reading.currency, inStock: result.reading.inStock, checkedAt: now } })] : []),
    db.workerAssetPriceSource.update({ where: { id }, data: { lastPrice: price, lastOkAt: now, lastCheckedAt: now, lastError: null, failingSince: null, pendingPrice: null } }),
  ]);
  await syncReplacement(source.assetId);
  return { ok: true, price, held: false, changed };
}

/** Adds a shop page and checks it straight away, so the price shows at once (or why it can't be read). */
export async function addSource(ctx: RequestContext, assetId: string, input: PriceSourceInput) {
  const sourceId = await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const row = await tx.workerAssetPriceSource.create({ data: { assetId, url: input.url, label: input.label, selector: input.selector } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetPriceSource", entityId: row.id, action: "added", diff: { tool: asset.number, shop: input.label ?? siteName(input.url) } });
    return row.id;
  });
  await checkSource(sourceId);
  return pricesFor(ctx, assetId);
}

async function ownSource(ctx: RequestContext, assetId: string, id: string) {
  await ownAsset(db, ctx, assetId);
  const source = await db.workerAssetPriceSource.findFirst({ where: { id, assetId } });
  if (!source) throw notFound("That shop page isn't there any more");
  return source;
}

export async function updateSource(ctx: RequestContext, assetId: string, id: string, input: PriceSourceInput) {
  const before = await ownSource(ctx, assetId, id);
  await db.$transaction(async (tx) => {
    await tx.workerAssetPriceSource.update({ where: { id }, data: { url: input.url, label: input.label, selector: input.selector } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetPriceSource", entityId: id, action: "updated", diff: { shop: input.label ?? siteName(input.url) } });
  });
  // A new address or selector: read it again now.
  if (before.url !== input.url || before.selector !== input.selector) await checkSource(id);
  return pricesFor(ctx, assetId);
}

export async function removeSource(ctx: RequestContext, assetId: string, id: string) {
  const before = await ownSource(ctx, assetId, id);
  await db.$transaction(async (tx) => {
    await tx.workerAssetPriceSource.delete({ where: { id } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetPriceSource", entityId: id, action: "removed", diff: { shop: before.label ?? siteName(before.url) } });
  });
  await syncReplacement(assetId);
  return pricesFor(ctx, assetId);
}

/** Check now, from the price card. */
export async function checkNow(ctx: RequestContext, assetId: string, id: string) {
  await ownSource(ctx, assetId, id);
  await checkSource(id);
  return pricesFor(ctx, assetId);
}

/** Which pages are due: weekly, a held reading the next day, and a failing page daily for its first week. */
function dueWhere(now: Date) {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  return {
    asset: { deletedAt: null, archivedAt: null },
    OR: [
      { lastCheckedAt: null },
      { lastCheckedAt: { lt: daysAgo(CHECK_EVERY_DAYS) } },
      { pendingPrice: { not: null }, lastCheckedAt: { lt: daysAgo(0.8) } },
      { failingSince: { gt: daysAgo(7) }, lastCheckedAt: { lt: daysAgo(0.8) } },
    ],
  };
}

/** The background job: checks the pages that are due, one at a time with a pause between. */
export async function runDueChecks(limit = 30): Promise<number> {
  const due = await db.workerAssetPriceSource.findMany({ where: dueWhere(new Date()), orderBy: { lastCheckedAt: { sort: "asc", nulls: "first" } }, take: limit, select: { id: true } });
  for (const [index, source] of due.entries()) {
    if (index) await new Promise((resolve) => setTimeout(resolve, 4_000));
    await checkSource(source.id);
  }
  return due.length;
}
