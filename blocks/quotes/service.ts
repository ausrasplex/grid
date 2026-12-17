// Public service API of the quotes block (docs/quotations-block.md, phase 3a).
//
// A quote is edited as a draft (Quote + QuoteLine). Sending freezes it into
// a revision (Rev A, B…) with a snapshot and a PDF, so nothing about a sent
// quote changes later. "Edit" on a sent quote reopens it as a draft; the
// next send is the next revision.

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import {
  addressColumnsWithPrefix,
  addressFromPrefixedColumns,
  app,
  badRequest,
  conflict,
  emptyAddress,
  forbidden,
  hasStandardsLibrary,
  notFound,
  lineStandardText,
  readLineStandards,
  refuseWhileUsed,
  requireCompany,
  type Address,
  type KitSettingsInfo,
  type RequestContext,
} from "@grid/core";
import { attachFile, audit, cacheRoot, db, getRenderingSettings, numberFloor, pageDpi, pdfLongestSideInches, readStoredFile, renderPdfPages, saveGeneratedFile, type Prisma, type Tx } from "@grid/db";
import { createProject, getProject } from "@grid/block-projects";
import { getSite } from "@grid/block-sites";
import { emailTrail } from "@grid/block-sending";
import { clientIdsNamed, clientsById, quoteDetails, requireClient, setPreferredTemplate, type ClientRow } from "@grid/block-clients";
import { createSignRequest, latestSignRequest, maskEmail, revokeSignRequests } from "@grid/block-signatures";
import { markupLabel, readMarkupContext, type MarkupContext } from "@grid/block-materials/markups";
import { keepMarkupContext, materialsForLines } from "./markups";
import { calculate, formatMoney, type LineInput, type LineResult, type Settings as MathSettings, type TaxRate } from "./money";
import { totalsFor, type QuoteSnapshot } from "./snapshot";
import { firstName } from "@grid/block-templates/email-types";
import type { QuoteDocData } from "./doc/values";

/** A quote's site address columns (siteAddress, siteStreet, siteSuburb…); none clears them. */
const siteAddressColumns = (address: Address | null) => addressColumnsWithPrefix(address ?? emptyAddress, "site");

export type { QuoteSnapshot } from "./snapshot";
import type {
  CreateQuoteInput,
  PriceItemInput,
  SendInput,
  UploadQuoteInput,
  TaxCodeInput,
  TaxSettingsInput,
  UpdateQuoteInput,
  UserSettingsInput,
  LineInputData,
} from "./validation";

const MOD = "quotes";
const cents = (amount: Prisma.Decimal | number | null | undefined) => (amount == null ? null : Math.round(Number(amount) * 100));
const day = (date: Date) => date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

async function emit(event: string, payload: unknown, ctx: RequestContext) {
  await app().events.emit(event, payload, { emittedBy: MOD, companyId: ctx.companyId, actorId: ctx.userId });
}

// ---------------------------------------------------------------------
// Tax & currency (§3a)
// ---------------------------------------------------------------------

/** The company's tax settings, created with Australian defaults the first time. */
export async function taxSettings(companyId: string, tx: Tx = db) {
  let taxSettings = await tx.taxSettings.findUnique({ where: { companyId } });
  if (!taxSettings) {
    // First use: set up GST 10% and GST-free. Several parts of one page
    // (Home's Quotes tile and "Needs attention") can get here at the same
    // moment, so take a lock for this business and check again inside it:
    // the second one waits, then finds the settings already made.
    const setUp = async (lockTx: Tx) => {
      await lockTx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tax-settings:${companyId}`}))`;
      const existing = await lockTx.taxSettings.findUnique({ where: { companyId } });
      if (existing) return existing;
      let codes = await lockTx.taxCode.findMany({ where: { companyId }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
      if (!codes.length) {
        await lockTx.taxCode.createMany({
          data: [
            { companyId, name: "GST 10%", label: "GST", rate: 0.1, sort: 0 },
            { companyId, name: "GST-free", label: "GST-free", rate: 0, sort: 1 },
          ],
        });
        codes = await lockTx.taxCode.findMany({ where: { companyId }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
      }
      return lockTx.taxSettings.create({ data: { companyId, defaultTaxCodeId: codes[0]?.id ?? null } });
    };
    // Already inside a transaction: lock in it (held until it finishes). Otherwise a short one of our own.
    taxSettings = tx === db ? await db.$transaction((lockTx) => setUp(lockTx)) : await setUp(tx);
  }
  const codes = await tx.taxCode.findMany({ where: { companyId }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
  // Deleted rates stay in the list (marked deleted, never active) so quotes that use them still add up.
  return {
    ...taxSettings,
    codes: codes.map((code) => ({ id: code.id, name: code.name, label: code.label, rate: Number(code.rate), ratePct: Number(code.rate) * 100, active: code.active && !code.deletedAt, deleted: !!code.deletedAt })),
  };
}

export type TaxSettingsView = Awaited<ReturnType<typeof taxSettings>>;

// ---------------------------------------------------------------------
// Settings › You › Quote screen: each person's own, in each business
// ---------------------------------------------------------------------

/** What swiping a quote line does for this person (the defaults until they change it). */
export async function userSettings(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const row = await db.quoteUserSettings.findUnique({ where: { companyId_userId: { companyId, userId: ctx.userId } } });
  return { swipeLeft: row?.swipeLeft ?? "DELETE", swipeRight: row?.swipeRight ?? "DUPLICATE" };
}

export async function updateUserSettings(ctx: RequestContext, input: UserSettingsInput) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    await tx.quoteUserSettings.upsert({ where: { companyId_userId: { companyId, userId: ctx.userId } }, create: { companyId, userId: ctx.userId, ...input }, update: input });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "QuoteUserSettings", entityId: ctx.userId, action: "updated", diff: input as Prisma.InputJsonValue });
  });
  return userSettings(ctx);
}

export async function getTaxSettings(ctx: RequestContext) {
  return taxSettings(requireCompany(ctx));
}

export async function updateTaxSettings(ctx: RequestContext, input: TaxSettingsInput) {
  const companyId = requireCompany(ctx);
  await taxSettings(companyId);
  if (input.defaultTaxCodeId && !(await db.taxCode.findFirst({ where: { id: input.defaultTaxCodeId, companyId, deletedAt: null } }))) {
    throw badRequest("Pick one of your tax codes as the default");
  }
  try {
    new Intl.NumberFormat(input.locale, { style: "currency", currency: input.currency });
  } catch {
    throw badRequest("That currency or locale isn't recognised");
  }
  await db.$transaction(async (tx) => {
    await tx.taxSettings.update({ where: { companyId }, data: input });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "TaxSettings", entityId: companyId, action: "updated", diff: input as Prisma.InputJsonValue });
  });
  return taxSettings(companyId);
}

export async function saveTaxCode(ctx: RequestContext, id: string | null, input: TaxCodeInput) {
  const companyId = requireCompany(ctx);
  const data = { name: input.name, label: input.label, rate: input.ratePct / 100, active: input.active };
  if (id) {
    const result = await db.taxCode.updateMany({ where: { id, companyId, deletedAt: null }, data });
    if (!result.count) throw notFound("Tax code not found");
  } else {
    const codeCount = await db.taxCode.count({ where: { companyId } });
    await db.taxCode.create({ data: { companyId, ...data, sort: codeCount } });
  }
  return taxSettings(companyId);
}

/** What uses a tax rate, for the Delete box: price list items, draft quotes, and whether it's the default. */
export async function taxCodeUsage(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const settings = await taxSettings(companyId);
  if (!(await db.taxCode.count({ where: { id, companyId, deletedAt: null } }))) throw notFound("Tax rate not found");
  const [priceItems, draftQuotes] = await Promise.all([
    db.priceItem.count({ where: { companyId, taxCodeId: id, deletedAt: null } }),
    db.quote.count({ where: { companyId, status: "DRAFT", lines: { some: { taxCodeId: id } } } }),
  ]);
  return { priceItems, draftQuotes, isDefault: settings.defaultTaxCodeId === id };
}

/**
 * Deletes a tax rate. Price list items and draft quotes using it move to
 * `moveTo` (another rate, or null for no tax), and so does the default.
 * Sent quotes keep it: their PDFs are frozen, and the rate is only hidden.
 */
export async function deleteTaxCode(ctx: RequestContext, id: string, moveTo: string | null) {
  const companyId = requireCompany(ctx);
  const settings = await taxSettings(companyId);
  if (moveTo === id) throw badRequest("Pick a different rate to move them to");
  return db.$transaction(async (tx) => {
    const code = await tx.taxCode.findFirst({ where: { id, companyId, deletedAt: null } });
    if (!code) throw notFound("Tax rate not found");
    if (moveTo && !(await tx.taxCode.count({ where: { id: moveTo, companyId, deletedAt: null } }))) throw badRequest("Pick one of your tax rates to move them to");
    const items = await tx.priceItem.updateMany({ where: { companyId, taxCodeId: id, deletedAt: null }, data: { taxCodeId: moveTo } });
    const lines = await tx.quoteLine.updateMany({ where: { taxCodeId: id, quote: { companyId, status: "DRAFT" } }, data: { taxCodeId: moveTo } });
    if (settings.defaultTaxCodeId === id) await tx.taxSettings.update({ where: { companyId }, data: { defaultTaxCodeId: moveTo } });
    await tx.taxCode.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      entityType: "TaxCode",
      entityId: id,
      action: "deleted",
      diff: { name: code.name, movedTo: moveTo, priceItems: items.count, draftLines: lines.count },
    });
    return taxSettings(companyId, tx);
  });
}

// ---------------------------------------------------------------------
// Labour & set prices (was the price list; Materials part 5 step 4)
// ---------------------------------------------------------------------

type PriceItemRecord = Prisma.PriceItemGetPayload<object>;

/**
 * A Labour & set prices item as lists show it: a labour rate or a set price.
 * Materials aren't here any more: quotes pick them from Materials
 * (docs/materials-block.md §8).
 */
function priceItemView(item: PriceItemRecord, showCost: boolean) {
  return {
    id: item.id,
    kind: item.kind,
    name: item.name,
    unit: item.unit,
    cost: showCost ? (item.cost == null ? null : Number(item.cost)) : null,
    sell: Number(item.sell),
    taxCodeId: item.taxCodeId,
    supplier: item.supplier,
    supplierCode: item.supplierCode,
    /** Starred: shown first when quoting (shared by the business). */
    favourite: item.favourite,
  };
}

export type PriceItemView = ReturnType<typeof priceItemView>;

export async function listPriceItems(ctx: RequestContext, options: { q?: string; kind?: "LABOUR" | "SET"; ids?: string[] } = {}) {
  const companyId = requireCompany(ctx);
  const words = (options.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const where: Prisma.PriceItemWhereInput = {
    companyId,
    deletedAt: null,
    // Old material items were moved to Materials; never show one if any is left.
    kind: options.kind ?? { in: ["LABOUR", "SET"] },
    ...(options.ids ? { id: { in: options.ids } } : {}),
    AND: words.map((word) => ({
      OR: [
        { name: { contains: word, mode: "insensitive" as const } },
        { supplierCode: { contains: word, mode: "insensitive" as const } },
        { supplier: { contains: word, mode: "insensitive" as const } },
      ],
    })),
  };
  // Starred first, never cut off by the limit.
  const [favourites, others] = await Promise.all([
    db.priceItem.findMany({ where: { AND: [where, { favourite: true }] }, orderBy: { name: "asc" }, take: 200 }),
    db.priceItem.findMany({ where: { AND: [where, { favourite: false }] }, orderBy: { name: "asc" }, take: 300 }),
  ]);
  const showCost = ctx.permissions.has("quotes.costs.view");
  return [...favourites, ...others].map((row) => priceItemView(row, showCost));
}

export async function savePriceItem(ctx: RequestContext, id: string | null, input: PriceItemInput) {
  const companyId = requireCompany(ctx);
  const saved = await db.$transaction(async (tx) => {
    if (!input.name) throw badRequest("Give the item a name");
    const data = { ...input };
    let item;
    if (id) {
      const result = await tx.priceItem.updateMany({ where: { id, companyId, deletedAt: null }, data });
      if (!result.count) throw notFound("Item not found");
      item = await tx.priceItem.findUniqueOrThrow({ where: { id } });
    } else {
      item = await tx.priceItem.create({ data: { companyId, ...data } });
    }
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "PriceItem", entityId: item.id, action: id ? "updated" : "created", diff: data as Prisma.InputJsonValue });
    return item;
  });
  return priceItemView(saved, true);
}

export async function deletePriceItem(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const result = await db.priceItem.updateMany({ where: { id, companyId, deletedAt: null }, data: { deletedAt: new Date() } });
  if (!result.count) throw notFound("Item not found");
  return { id, deleted: true };
}

// ---------------------------------------------------------------------
// Quotes
// ---------------------------------------------------------------------

const quoteInclude = {
  lines: { orderBy: { sort: "asc" } },
  revisions: { orderBy: { sentAt: "asc" }, select: { id: true, label: true, sentAt: true, sentTo: true, pdfFileId: true, sentById: true } },
  events: { orderBy: { at: "desc" }, take: 50 },
} satisfies Prisma.QuoteInclude;

/** A quote with its client (from the clients block; removed clients still show). */
type QuoteRow = Prisma.QuoteGetPayload<{ include: typeof quoteInclude }> & { client: ClientRow | null };

async function ownQuote(tx: Tx, companyId: string, id: string): Promise<QuoteRow> {
  const quote = await tx.quote.findFirst({ where: { id, companyId, deletedAt: null }, include: quoteInclude });
  if (!quote) throw notFound("Quote not found");
  const client = (await clientsById(tx, companyId, [quote.clientId])).get(quote.clientId ?? "") ?? null;
  return { ...quote, client };
}

/** "Q-1001", "Q-1002"… (numbers typed by hand are skipped over). */
async function nextNumber(tx: Tx, companyId: string, prefix: string) {
  const rows = await tx.quote.findMany({ where: { companyId }, select: { number: true } });
  // Never one a quote removed for good had (docs/recently-deleted.md "Numbers").
  const floor = Math.max(1000, await numberFloor(tx, companyId, "quote"));
  const max = rows.reduce((total, row) => {
    const numberPart = Number(row.number.match(/(\d+)\s*$/)?.[1]);
    return Number.isFinite(numberPart) && numberPart > total ? numberPart : total;
  }, floor);
  return `${prefix}${max + 1}`;
}

async function event(tx: Tx, quoteId: string, type: string, byUserId: string | null, note?: string | null) {
  await tx.quoteEvent.create({ data: { quoteId, type, byUserId, note: note ?? null } });
}

export function linesForMaths(
  lines: {
    qty: Prisma.Decimal | number;
    sell: Prisma.Decimal | number;
    cost: Prisma.Decimal | number | null;
    taxCodeId: string | null;
    optional: boolean;
    kind: string | null;
    markupPct?: Prisma.Decimal | number | null;
    markupFrom?: string | null;
    categoryId?: string | null;
    kitFixed?: boolean;
  }[],
): LineInput[] {
  return lines.map((line) => ({
    qty: Number(line.qty),
    unitCents: cents(line.sell)!,
    unitCostCents: cents(line.cost),
    taxCodeId: line.taxCodeId,
    optional: line.optional,
    material: line.kind === "MATERIAL",
    markupPct: line.markupPct == null ? null : Number(line.markupPct),
    markupFrom: line.markupFrom === "KIT" ? "KIT" : line.markupFrom === "LINE" ? "LINE" : null,
    categoryId: line.categoryId ?? null,
    fixedPrice: line.kitFixed ?? false,
  }));
}

const NO_KIT_SETTINGS: KitSettingsInfo = { display: "PER_KIT", marginTargetPct: null };

/**
 * Settings › Kits, from the kits Block when the business has it on
 * (its kitSettings hook): how Kits show on the PDF and the margin to warn
 * under. Without it, each Kit line keeps its own display.
 */
export async function kitSettingsFor(companyId: string): Promise<KitSettingsInfo> {
  const registry = app().registry;
  const providers = registry.blocks.filter((block) => block.kitSettings);
  if (!providers.length) return NO_KIT_SETTINGS;
  const rows = await db.companyBlock.findMany({ where: { companyId, enabled: true }, select: { blockId: true } });
  const enabled = registry.effectiveEnabled(rows.map((row) => row.blockId));
  const provider = providers.find((block) => block.required || enabled.has(block.id));
  return provider ? (await provider.kitSettings!())(companyId) : NO_KIT_SETTINGS;
}

/** The Kit a line was added from, as it goes in the snapshot (display as Settings › Kits says). */
function kitOf(line: { kitGroup: string | null; kitName: string | null; kitDetail: string | null; kitQty: Prisma.Decimal | null; kitDisplay: string | null }, kitSettings: KitSettingsInfo) {
  if (!line.kitGroup) return null;
  return {
    group: line.kitGroup,
    name: line.kitName ?? "Kit",
    detail: line.kitDetail,
    qty: line.kitQty == null ? 1 : Number(line.kitQty),
    display: kitSettings.display === "ALWAYS_LINE" ? ("LINE" as const) : line.kitDisplay === "LINE" ? ("LINE" as const) : ("ITEMISED" as const),
  };
}

/** The quote's maths settings: its tax mode, the company's rounding and rates, and its materials markup. */
export function mathSettings(
  quote: { pricesIncludeTax: boolean; materialsMarkup: boolean; materialsMarkupPct: Prisma.Decimal | null; markupContext?: Prisma.JsonValue | null },
  settings: { rounding: string; codes: TaxRate[] },
): MathSettings {
  return {
    pricesIncludeTax: quote.pricesIncludeTax,
    rounding: settings.rounding as "LINE" | "TOTAL",
    codes: settings.codes,
    materialsMarkupPct: quote.materialsMarkup && quote.materialsMarkupPct != null ? Number(quote.materialsMarkupPct) : null,
    // The job's, client's, category and business markups kept on it (docs/materials-block.md §8).
    markupContext: readMarkupContext(quote.markupContext),
  };
}

/**
 * What the customer agreed to pay: once accepted with extras chosen, the
 * sent revision's total with those extras (the draft lines may differ).
 */
async function acceptedTotals(quotes: { status: string; currentRevisionId: string | null; acceptedOptions: unknown }[]) {
  const ids = quotes.filter((quote) => quote.status === "ACCEPTED" && quote.currentRevisionId && Array.isArray(quote.acceptedOptions) && quote.acceptedOptions.length).map((quote) => quote.currentRevisionId!);
  if (!ids.length) return new Map<string, number>();
  const revisions = await db.quoteRevision.findMany({ where: { id: { in: ids } }, select: { id: true, snapshot: true } });
  const chosen = new Map(quotes.map((quote) => [quote.currentRevisionId, (quote.acceptedOptions as number[]) ?? []]));
  return new Map(revisions.map((revision) => [revision.id, totalsFor(revision.snapshot as unknown as QuoteSnapshot, chosen.get(revision.id) ?? []).totalCents]));
}

export async function listQuotes(ctx: RequestContext, options: { tab?: "open" | "draft" | "sent" | "won" | "all"; q?: string; clientIds?: string[]; limit?: number } = {}) {
  const companyId = requireCompany(ctx);
  const tab = options.tab ?? "open";
  const status: Prisma.QuoteWhereInput["status"] =
    tab === "draft" ? "DRAFT" : tab === "sent" ? "SENT" : tab === "won" ? "ACCEPTED" : tab === "open" ? { in: ["DRAFT", "SENT"] } : undefined;
  const words = (options.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const clientsNamed = await Promise.all(words.map((word) => clientIdsNamed(companyId, word)));
  const rows = await db.quote.findMany({
    where: {
      companyId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(options.clientIds ? { clientId: { in: options.clientIds } } : {}),
      AND: words.map((word, index) => ({
        OR: [
          { number: { contains: word, mode: "insensitive" as const } },
          { title: { contains: word, mode: "insensitive" as const } },
          { siteAddress: { contains: word, mode: "insensitive" as const } },
          { clientId: { in: clientsNamed[index]! } },
        ],
      })),
    },
    include: { lines: true },
    orderBy: { updatedAt: "desc" },
    take: options.limit ?? 200,
  });
  const settings = await taxSettings(companyId);
  const agreed = await acceptedTotals(rows);
  const clients = await clientsById(db, companyId, rows.map((row) => row.clientId));
  return rows.map((row) => {
    const totals = calculate(linesForMaths(row.lines), mathSettings(row, settings));
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      clientName: clients.get(row.clientId ?? "")?.label ?? null,
      siteAddress: row.siteAddress,
      status: row.status,
      totalCents: row.uploadedTotal != null ? cents(row.uploadedTotal)! : (agreed.get(row.currentRevisionId ?? "") ?? totals.totalCents),
      uploaded: !!row.uploadedFileId,
      /** For the Quotes list's filters (Dec 2026): its job, and whether it's a Variation. */
      projectId: row.projectId,
      variation: !!row.variationOfId,
      createdAt: row.createdAt,
      validUntil: row.validUntil,
      sentAt: row.sentAt,
      viewedAt: row.viewedAt,
      updatedAt: row.updatedAt,
      revisions: 0,
    };
  });
}

/** Quotes that hold a job's one main quote: a new main quote waits until it's declined, expired, withdrawn or voided. */
const LIVE_MAIN = ["DRAFT", "SENT", "ACCEPTED"] as const;

/**
 * One main quote per job (docs/stage-2-projects.md "Job first, then quote").
 * Its changes come as Variations (when they're built), not a second quote.
 */
async function assertRoomForMainQuote(tx: Tx, companyId: string, projectId: string) {
  const live = await tx.quote.findFirst({
    where: { companyId, projectId, deletedAt: null, variationOfId: null, status: { in: [...LIVE_MAIN] } },
    select: { number: true, status: true },
    orderBy: { createdAt: "desc" },
  });
  if (!live) return;
  const how = live.status === "ACCEPTED" ? "was accepted" : live.status === "SENT" ? "is with the client" : "is a draft";
  throw conflict(`This job already has quote ${live.number}, which ${how}. A job has one main quote: change that one, add a Variation to it, or decline, withdraw or void it first.`);
}

/**
 * Starts a quote. Every quote is on a job (decided Dec 2026): from a job's
 * Quote card it's for that job, with the job's client and address; from the
 * Quotes list a job is made for it first (New, like any job), at the site
 * picked or the address typed.
 */
export async function createQuote(ctx: RequestContext, input: CreateQuoteInput) {
  const companyId = requireCompany(ctx);
  const job = input.projectId ? await getProject(ctx, input.projectId) : null;
  if (job) await assertRoomForMainQuote(db, companyId, job.id);
  // Started from a floor: check the place, and use the site's address unless one was typed.
  const place = !job && input.siteId ? await placeFor(ctx, input.siteId, input.buildingId ?? null, input.levelId ?? null) : null;
  const clientId = input.clientId ?? job?.clientId ?? null;
  const client = clientId ? await requireClient(db, companyId, clientId) : null;
  const address = input.siteAddress ?? (job ? job.site.addressParts : null) ?? place?.addressParts ?? client?.addressParts ?? null;

  // No job yet: make it now, so the quote has somewhere to live from the start.
  let projectId = job?.id ?? null;
  if (!projectId) {
    if (!place && !address) throw badRequest("Add the site address, so the job for this quote knows where it is");
    projectId = await makeJobFromQuote(ctx, {
      title: input.title,
      clientId,
      ...siteAddressColumns(address),
      siteId: place?.siteId ?? null,
      buildingId: place?.buildingId ?? null,
      levelId: place?.levelId ?? null,
    });
  }

  const quote = await db.$transaction(async (tx) => {
    await assertRoomForMainQuote(tx, companyId, projectId);
    const settings = await taxSettings(companyId, tx);
    const quote = await tx.quote.create({
      data: {
        companyId,
        number: await nextNumber(tx, companyId, settings.quotePrefix),
        title: input.title,
        clientId: client?.id ?? null,
        ...siteAddressColumns(address),
        siteId: place?.siteId ?? null,
        buildingId: place?.buildingId ?? null,
        levelId: place?.levelId ?? null,
        projectId,
        pricesIncludeTax: settings.pricesIncludeTax,
        validUntil: new Date(Date.now() + settings.validityDays * 86_400_000),
        terms: settings.defaultTerms,
        createdById: ctx.userId,
      },
    });
    await event(tx, quote.id, "CREATED", ctx.userId);
    if (!job) await event(tx, quote.id, "JOB_CREATED", ctx.userId, "Every quote is on a job: one was made for it");
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId, entityType: "Quote", entityId: quote.id, action: "created", diff: { number: quote.number, title: input.title } });
    await keepMarkupContext(tx, companyId, quote.id);
    return quote;
  });
  await emit("quotes.created", { quoteId: quote.id, projectId }, ctx);
  return { id: quote.id, number: quote.number, projectId };
}

/** "Job 15%", "Client: Hammond Builders 18%", "Cable 15%": where a line's markup came from. */
function markupLabelFor(choice: NonNullable<LineResult["markup"]>, context: MarkupContext | null, categoryId: string | null) {
  return markupLabel(choice, { clientName: context?.clientName, categoryName: categoryId ? context?.categories[categoryId]?.name : null });
}

/** Everything the editor and quote page need. Costs only with quotes.costs.view. */
export async function getQuote(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const quote = await ownQuote(db, companyId, id);
  const settings = await taxSettings(companyId);
  const showCost = ctx.permissions.has("quotes.costs.view");
  const markupContext = readMarkupContext(quote.markupContext);
  const totals = calculate(linesForMaths(quote.lines), mathSettings(quote, settings));
  const kitSettings = await kitSettingsFor(companyId);
  const names = new Map(
    (await db.user.findMany({ where: { id: { in: [...quote.events.map((event) => event.byUserId ?? ""), ...quote.revisions.map((revision) => revision.sentById)] } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]),
  );
  return {
    id: quote.id,
    number: quote.number,
    title: quote.title,
    status: quote.status,
    client: quote.client,
    clientId: quote.clientId,
    siteAddress: quote.siteAddress,
    siteAddressParts: quote.siteAddress ? addressFromPrefixedColumns(quote, "site") : null,
    clientView: quote.clientView,
    pricesIncludeTax: quote.pricesIncludeTax,
    validUntil: quote.validUntil,
    intro: quote.intro,
    terms: quote.terms,
    /** The template it's drawn with: its own choice, else the client's, else the default. */
    templateId: quote.templateId,
    template: await templateFor(companyId, quote),
    templates: await (await import("@grid/block-templates/documents")).templateChoices(companyId, DOC_TYPE),
    clientTemplateId: quote.client?.preferredTemplateId ?? null,
    /** The T&C file: the quote's own choice, and what its template would use. */
    termsChoice: quote.termsChoice as "TEMPLATE" | "CHOSEN" | "NONE",
    termsDocId: quote.termsDocId,
    termsPlacement: quote.termsPlacement as "END" | "SEPARATE" | null,
    termsDocs: await (await import("./terms")).termsChoicesFor(companyId),
    termsFile: await termsNow(companyId, quote),
    internalNotes: quote.internalNotes,
    projectId: quote.projectId,
    /** The job's name, for the "← Job name" link above the title (Dec 2026). */
    projectName: quote.projectId ? ((await db.project.findFirst({ where: { id: quote.projectId }, select: { name: true } }))?.name ?? null) : null,
    sentAt: quote.sentAt,
    acceptedAt: quote.acceptedAt,
    acceptedHow: quote.acceptedHow,
    acceptedNote: quote.acceptedNote,
    acceptedOptions: (quote.acceptedOptions as number[] | null) ?? [],
    viewedAt: quote.viewedAt,
    link: await latestSignRequest(ctx, MOD, quote.id, "/q/"),
    /** Emails to the client about it, and when they were opened (docs/business-email.md "Email tracking"). */
    emails: await emailTrail(companyId, MOD, quote.id),
    acceptedTotalCents: (await acceptedTotals([quote])).get(quote.currentRevisionId ?? "") ?? null,
    declinedAt: quote.declinedAt,
    declineReason: quote.declineReason,
    voidedAt: quote.voidedAt,
    voidReason: quote.voidReason,
    /** "Void and redo": the quote this one replaces, and the one that replaced it. */
    redoOf: quote.redoOfId ? await db.quote.findFirst({ where: { id: quote.redoOfId, companyId, deletedAt: null }, select: { id: true, number: true } }) : null,
    redoneAs: await db.quote.findFirst({ where: { redoOfId: quote.id, companyId, deletedAt: null }, select: { id: true, number: true } }),
    // Variations (docs/quotations-block.md "Variations"): the main quote it changes, or the ones under it.
    variationOf: quote.variationOfId ? await db.quote.findFirst({ where: { id: quote.variationOfId, companyId }, select: { id: true, number: true, title: true, status: true } }) : null,
    variations: quote.variationOfId
      ? []
      : await db.quote.findMany({ where: { variationOfId: quote.id, companyId, deletedAt: null }, orderBy: { variationNumber: "asc" }, select: { id: true, number: true, title: true, status: true } }),
    // On a main quote that's gone out; a variation offers another for its main quote.
    canAddVariation: !!quote.projectId && (quote.variationOfId ? ["SENT", "ACCEPTED"].includes((await db.quote.findFirst({ where: { id: quote.variationOfId, companyId, deletedAt: null }, select: { status: true } }))?.status ?? "") : quote.status === "SENT" || quote.status === "ACCEPTED"),
    /** On for everyone; the % only with quotes.costs.view. */
    materialsMarkup: quote.materialsMarkup,
    materialsMarkupPct: showCost && quote.materialsMarkupPct != null ? Number(quote.materialsMarkupPct) : null,
    /** The job's, client's, category and business markups it's priced with (only with costs, for the live totals). */
    markupContext: showCost ? markupContext : null,
    lines: quote.lines.map((line, index) => ({
      id: line.id,
      section: line.section,
      priceItemId: line.priceItemId,
      materialId: line.materialId,
      kind: line.kind,
      description: line.description,
      qty: Number(line.qty),
      unit: line.unit,
      cost: showCost && line.cost != null ? Number(line.cost) : null,
      sell: Number(line.sell),
      /** The price per unit set by the materials markup, when it prices this line (so it shows without the cost). */
      markupSell: totals.lines[index]!.markedUp ? totals.lines[index]!.unitCents / 100 : null,
      taxCodeId: line.taxCodeId,
      optional: line.optional,
      takeoffKey: line.takeoffKey,
      /** The line's own markup (typed or from its Kit): only for people who see costs. */
      markupPct: showCost && line.markupPct != null ? Number(line.markupPct) : null,
      markupFrom: showCost ? (line.markupFrom as "LINE" | "KIT" | null) : null,
      categoryId: line.categoryId,
      /** Where the markup pricing it came from ("Job 15%", "Cable 15%"): only for people who see costs. */
      markupSource: showCost && totals.lines[index]!.markup ? markupLabelFor(totals.lines[index]!.markup!, markupContext, line.categoryId) : null,
      customRate: line.customRate,
      kitGroup: line.kitGroup,
      kitId: line.kitId,
      kitName: line.kitName,
      kitDetail: line.kitDetail,
      kitQty: line.kitQty == null ? null : Number(line.kitQty),
      kitDisplay: line.kitDisplay as "LINE" | "ITEMISED" | null,
      kitFixed: line.kitFixed,
      /** Standards it's done to ("As per AS/NZS 3000:2018 Cl 3.7.2"). */
      standards: readLineStandards(line.standards),
    })),
    totals: { ...totals, costCents: showCost ? totals.costCents : 0, margin: showCost ? totals.margin : null },
    /** Settings › Kits: how Kits show on the PDF, and the margin to warn under (only with costs). */
    kits: { ...kitSettings, marginTargetPct: showCost ? kitSettings.marginTargetPct : null },
    revisions: quote.revisions.map((revision) => ({ id: revision.id, label: revision.label, sentAt: revision.sentAt, sentTo: revision.sentTo, hasPdf: !!revision.pdfFileId, sentBy: names.get(revision.sentById) ?? "Someone" })),
    events: quote.events.map((event) => ({ type: event.type, at: event.at, by: event.byUserId ? (names.get(event.byUserId) ?? "Someone") : null, note: event.note })),
    settings: { currency: settings.currency, locale: settings.locale, taxName: settings.taxName, rounding: settings.rounding, defaultTaxCodeId: settings.defaultTaxCodeId, codes: settings.codes, ...(await userSettings(ctx)) },
    canSeeCosts: showCost,
    /** A Standards library is on: lines get Add a Standard (docs/standards-block.md). */
    standardsOn: hasStandardsLibrary(ctx),
    /** Made outside Grid: its PDF and the total written on it. */
    uploaded: quote.uploadedFileId ? { fileId: quote.uploadedFileId, totalCents: quote.uploadedTotal != null ? cents(quote.uploadedTotal)! : null } : null,
  };
}

export type QuoteView = Awaited<ReturnType<typeof getQuote>>;

/** Saves the draft. Lines are replaced as a whole (the editor sends them all). */
export async function updateQuote(ctx: RequestContext, id: string, input: UpdateQuoteInput) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const quote = await ownQuote(tx, companyId, id);
    if (quote.status !== "DRAFT") throw conflict("This quote has been sent. Tap Edit to make a new revision.");
    // A different client must be one on the list (keeping a since-removed one is fine).
    if (input.clientId && input.clientId !== quote.clientId) await requireClient(tx, companyId, input.clientId);
    const showCost = ctx.permissions.has("quotes.costs.view");
    const { lines, materialsMarkup, materialsMarkupPct, siteAddress, templateForClient, ...fields } = input;
    if (fields.templateId && fields.templateId !== quote.templateId) {
      const template = await tx.docTemplate.findFirst({ where: { id: fields.templateId, companyId, docType: DOC_TYPE, deletedAt: null }, select: { id: true } });
      if (!template) throw badRequest("Pick a quote template from the list");
    }
    if (fields.termsDocId && fields.termsDocId !== quote.termsDocId) {
      const doc = await tx.quoteTermsDoc.findFirst({ where: { id: fields.termsDocId, companyId, archivedAt: null }, select: { id: true } });
      if (!doc) throw badRequest("Pick Terms & conditions from the list");
    }
    // "Use for this client from now on": the client's quotes start with it.
    const clientId = input.clientId !== undefined ? input.clientId : quote.clientId;
    const chosenTemplateId = (fields.templateId !== undefined ? fields.templateId : quote.templateId) ?? null;
    if (templateForClient === true && clientId && chosenTemplateId) await setPreferredTemplate(tx, companyId, clientId, chosenTemplateId);
    // Switched off: the client goes back to the default (if this was theirs).
    if (templateForClient === false && clientId && quote.client?.id === clientId && chosenTemplateId && quote.client.preferredTemplateId === chosenTemplateId) {
      await setPreferredTemplate(tx, companyId, clientId, null);
    }
    // The materials markup is set by people who can see costs; anyone else's change is ignored.
    const markup = showCost ? { ...(materialsMarkup !== undefined ? { materialsMarkup } : {}), ...(materialsMarkupPct !== undefined ? { materialsMarkupPct } : {}) } : {};
    await tx.quote.update({ where: { id }, data: { ...fields, ...(siteAddress !== undefined ? siteAddressColumns(siteAddress) : {}), ...markup } });
    const markupChanged =
      (markup.materialsMarkup !== undefined && markup.materialsMarkup !== quote.materialsMarkup) ||
      (markup.materialsMarkupPct !== undefined && markup.materialsMarkupPct !== (quote.materialsMarkupPct == null ? null : Number(quote.materialsMarkupPct)));
    if (markupChanged) {
      const on = markup.materialsMarkup ?? quote.materialsMarkup;
      const pct = markup.materialsMarkupPct !== undefined ? markup.materialsMarkupPct : quote.materialsMarkupPct == null ? null : Number(quote.materialsMarkupPct);
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Quote", entityId: id, action: "materials_markup_changed", diff: { number: quote.number, on, pct } });
    }
    if (lines) {
      // Without permission to see costs, keep the costs that were there, and
      // take a new price list line's cost from its item (the markup needs it).
      const keepCosts = !showCost;
      // Lines are matched by their material, else price list item, else description.
      const lineKey = (line: { materialId?: string | null; priceItemId?: string | null; description: string }) => line.materialId ?? line.priceItemId ?? line.description;
      const oldCost = new Map(quote.lines.map((line) => [lineKey(line), line.cost]));
      // Their own markups are kept the same way (they can't see or change them).
      const oldMarkup = new Map(quote.lines.map((line) => [`${line.kitGroup ?? ""}|${lineKey(line)}`, { markupPct: line.markupPct, markupFrom: line.markupFrom }]));
      const newItemIds = keepCosts ? lines.flatMap((line) => (line.priceItemId && !oldCost.has(line.priceItemId) ? [line.priceItemId] : [])) : [];
      const itemCost = new Map(
        newItemIds.length ? (await tx.priceItem.findMany({ where: { companyId, id: { in: newItemIds } }, select: { id: true, cost: true } })).map((item) => [item.id, item.cost]) : [],
      );
      // Each material line keeps its material's category (category markups).
      // Lines picked from Materials: checked, with their category and (for people who can't see costs) their cost.
      const materials = await materialsForLines(
        tx,
        companyId,
        lines.map((line) => (line.kind === "MATERIAL" ? line.materialId : null)),
        { allowRemoved: quote.lines.flatMap((line) => (line.materialId ? [line.materialId] : [])) },
      );
      await tx.quoteLine.deleteMany({ where: { quoteId: id } });
      if (lines.length) {
        await tx.quoteLine.createMany({
          data: lines.map((line, index) => ({
            quoteId: id,
            sort: index,
            section: line.section ?? null,
            priceItemId: line.materialId ? null : (line.priceItemId ?? null),
            materialId: line.kind === "MATERIAL" ? (line.materialId ?? null) : null,
            kind: line.kind,
            description: line.description,
            qty: line.qty,
            unit: line.unit,
            cost: keepCosts
              ? (oldCost.get(lineKey(line)) ?? (line.materialId ? (materials.get(line.materialId)?.cost ?? null) : (itemCost.get(line.priceItemId ?? "") ?? null)))
              : (line.cost ?? null),
            sell: line.sell,
            taxCodeId: line.taxCodeId,
            optional: line.optional,
            takeoffKey: line.takeoffKey ?? null,
            ...(keepCosts
              ? (oldMarkup.get(`${line.kitGroup ?? ""}|${lineKey(line)}`) ?? { markupPct: null, markupFrom: null })
              : { markupPct: line.markupPct ?? null, markupFrom: line.markupPct == null ? null : (line.markupFrom ?? "LINE") }),
            customRate: line.kind === "LABOUR" ? (line.customRate ?? false) : false,
            categoryId: line.kind === "MATERIAL" && line.materialId ? (materials.get(line.materialId)?.categoryId ?? null) : null,
            standards: (line.standards ?? []) as unknown as Prisma.InputJsonValue,
            ...kitColumns(line),
          })),
        });
      }
    }
    // A new client or job brings its own markups; otherwise the draft keeps what it has.
    await keepMarkupContext(tx, companyId, id);
  });
  return getQuote(ctx, id);
}

/** A line's Kit columns, from what the editor or the kits Block sent. */
function kitColumns(line: LineInputData) {
  if (!line.kitGroup) return { kitGroup: null, kitId: null, kitName: null, kitDetail: null, kitQty: null, kitDisplay: null, kitFixed: false };
  return {
    kitGroup: line.kitGroup,
    kitId: line.kitId ?? null,
    kitName: line.kitName ?? null,
    kitDetail: line.kitDetail ?? null,
    kitQty: line.kitQty ?? 1,
    kitDisplay: line.kitDisplay ?? "ITEMISED",
    kitFixed: line.kitFixed ?? false,
  };
}

/** A line another Block puts on a quote (the kits Block's Add Kit), with its cost and markup worked out there. */
export type NewQuoteLine = LineInputData;

/**
 * Adds lines to the end of a draft (the kits Block's Add Kit, docs/kits-block.md).
 * Costs and markups come from the server side, so people who can't see
 * costs still get Kits priced properly. Written to the activity log.
 */
export async function appendQuoteLines(ctx: RequestContext, quoteId: string, lines: NewQuoteLine[], note: { kitName: string; qty: number }) {
  const companyId = requireCompany(ctx);
  if (!ctx.permissions.has("quotes.create")) throw forbidden("You can't change quotes");
  await db.$transaction(async (tx) => {
    const quote = await ownQuote(tx, companyId, quoteId);
    if (quote.status !== "DRAFT") throw conflict("This quote has been sent. Tap Edit to make a new revision.");
    if (quote.uploadedFileId) throw conflict("This quote was made outside Grid, so it has no lines");
    const start = quote.lines.reduce((highest, line) => Math.max(highest, line.sort + 1), 0);
    if (quote.lines.length + lines.length > 500) throw badRequest("A quote can have up to 500 lines");
    const materials = await materialsForLines(tx, companyId, lines.map((line) => (line.kind === "MATERIAL" ? line.materialId : null)));
    await tx.quoteLine.createMany({
      data: lines.map((line, index) => ({
        quoteId,
        sort: start + index,
        section: line.section ?? null,
        priceItemId: line.materialId ? null : (line.priceItemId ?? null),
        materialId: line.kind === "MATERIAL" ? (line.materialId ?? null) : null,
        kind: line.kind,
        description: line.description,
        qty: line.qty,
        unit: line.unit,
        cost: line.cost ?? null,
        sell: line.sell,
        taxCodeId: line.taxCodeId,
        optional: line.optional,
        takeoffKey: null,
        markupPct: line.markupPct ?? null,
        markupFrom: line.markupPct == null ? null : (line.markupFrom ?? "KIT"),
        customRate: line.kind === "LABOUR" ? (line.customRate ?? false) : false,
        categoryId: line.kind === "MATERIAL" && line.materialId ? (materials.get(line.materialId)?.categoryId ?? null) : null,
        standards: (line.standards ?? []) as unknown as Prisma.InputJsonValue,
        ...kitColumns(line),
      })),
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Quote", entityId: quoteId, action: "kit_added", diff: { number: quote.number, kit: note.kitName, qty: note.qty, lines: lines.length } });
  });
}

// ---------------------------------------------------------------------
// The document: snapshot, PDF, sending
// ---------------------------------------------------------------------

const DOC_TYPE = "quotes.quote";

/** The template a quote is drawn with: its own choice, else its client's, else the business's default. */
async function templateFor(companyId: string, quote: { templateId: string | null; client: { preferredTemplateId?: string | null } | null }) {
  const { chooseTemplate } = await import("@grid/block-templates/documents");
  const chosen = await chooseTemplate(companyId, DOC_TYPE, [quote.templateId, quote.client?.preferredTemplateId]);
  return { id: chosen.templateId, name: chosen.name, versionId: chosen.versionId, settings: chosen.settings };
}

/** The T&C file a quote goes with right now (its choice, else its template's). */
async function termsNow(companyId: string, quote: Parameters<typeof templateFor>[1] & { termsChoice: string; termsDocId: string | null; termsPlacement: string | null }) {
  const { termsFor } = await import("./terms");
  return termsFor(companyId, quote, (await templateFor(companyId, quote)).settings);
}

/** Everything the PDF shows, frozen. Changing settings later never changes a sent quote. */
async function buildSnapshot(companyId: string, quoteId: string, userId: string, revision: string | null): Promise<QuoteSnapshot> {
  const quote = await ownQuote(db, companyId, quoteId);
  const template = await templateFor(companyId, quote);
  const settings = await taxSettings(companyId);
  const [company, user] = await Promise.all([
    db.company.findUniqueOrThrow({ where: { id: companyId }, select: { abn: true } }),
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, name: true, email: true } }),
  ]);
  const totals = calculate(linesForMaths(quote.lines), mathSettings(quote, settings));
  const kitSettings = await kitSettingsFor(companyId);
  const codeFor = (id: string | null) => settings.codes.find((code) => code.id === id);
  return {
    number: quote.number,
    revision,
    title: quote.title,
    date: day(new Date()),
    validUntil: day(quote.validUntil),
    // A person at a business: their own details, the business's filling the gaps, and its ABN.
    client: quote.client ? quoteDetails(quote.client) : null,
    siteAddress: quote.siteAddress,
    clientView: quote.clientView,
    intro: quote.intro,
    terms: quote.terms,
    lines: quote.lines.map((line, index) => ({
      section: line.section,
      description: line.description,
      qty: Number(line.qty),
      unit: line.unit,
      unitCents: totals.lines[index]!.unitCents,
      amountCents: totals.lines[index]!.amountCents,
      taxLabel: codeFor(line.taxCodeId)?.label ?? "",
      taxRate: codeFor(line.taxCodeId)?.rate ?? 0,
      optional: line.optional,
      kit: kitOf(line, kitSettings),
      // "As per AS/NZS 3000:2018 Cl 3.7.2", as they read when it went out.
      standards: readLineStandards(line.standards).map(lineStandardText),
      standardRefs: readLineStandards(line.standards),
    })),
    totals: {
      subtotalExCents: totals.subtotalExCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      optionsIncCents: totals.optionsIncCents,
      taxByCode: totals.taxByCode.map((code) => ({ label: code.label, rate: code.rate, taxCents: code.taxCents })),
    },
    tax: {
      taxName: settings.taxName,
      pricesIncludeTax: quote.pricesIncludeTax,
      rounding: settings.rounding as "LINE" | "TOTAL",
      currency: settings.currency,
      locale: settings.locale,
      registrationLabel: settings.registrationLabel,
      registrationNumber: company.abn,
      documentTitle: settings.documentTitle,
    },
    preparedBy: user,
    templateVersionId: template.versionId,
    templateName: template.name,
    termsFile: await (await import("./terms")).termsFor(companyId, quote, template.settings),
  };
}

/**
 * Renders a snapshot to PDF with the template version it was sent with
 * (the document code is loaded lazily: it pulls in react-dom/server).
 * Quotes sent before templates keep the built-in layout (document.tsx).
 */
export async function renderQuotePdf(
  companyId: string,
  snapshot: QuoteSnapshot,
  draft: boolean,
  signed?: { accepted: import("./document").Acceptance; certificate: import("@grid/block-signatures").CertificateInfo },
): Promise<Buffer> {
  const [{ themeFor, renderPdf, toHtml }, { createElement }] = await Promise.all([import("@grid/block-templates"), import("react")]);
  const theme = await themeFor(companyId);
  if (snapshot.templateVersionId) {
    const [{ renderDocument, renderDocumentPdf, templateVersion }, { SigningCertificate }, terms] = await Promise.all([
      import("@grid/block-templates/documents"),
      import("@grid/block-signatures/certificate"),
      import("./terms"),
    ]);
    if (await templateVersion(companyId, snapshot.templateVersionId)) {
      const data: QuoteDocData = { snapshot, draft, accepted: signed?.accepted, certificate: signed?.certificate, businessEmail: theme.email, businessPhone: theme.phone };
      // {signature}: the one kept when it was sent, else the preparer's now (drafts).
      const signature = snapshot.signature !== undefined ? snapshot.signature : { userId: snapshot.preparedBy.id ?? null };
      const base = { companyId, docType: DOC_TYPE, template: { versionId: snapshot.templateVersionId }, data, generatedBy: snapshot.preparedBy.name, signature };
      // T&C on the end: the quote, then its pages, then (once signed) the signing certificate.
      if (snapshot.termsFile?.placement === "END") {
        // Drawn without page numbers; the whole thing is numbered once joined (the T&C pages keep their own footers).
        const quoteRendered = await renderDocument({ ...base, format: "pdf", pageNumbers: false });
        const parts = [await renderPdf(quoteRendered.html, quoteRendered.pdf), await terms.termsBytes(snapshot.termsFile)];
        if (signed?.certificate) {
          const certificate = await renderDocument({ ...base, format: "pdf", pageNumbers: false, only: "after", after: createElement(SigningCertificate, { certificate: signed.certificate }) });
          parts.push(await renderPdf(certificate.html, certificate.pdf));
        }
        return terms.joinPdfs(parts, quoteRendered.pageNumbers ? { numberParts: [0, 2], marginsMm: quoteRendered.pdf.marginsMm } : undefined);
      }
      return renderDocumentPdf({ ...base, after: signed?.certificate ? createElement(SigningCertificate, { certificate: signed.certificate }) : undefined });
    }
  }
  const { QuoteDocument } = await import("./document");
  return renderPdf(await toHtml(createElement(QuoteDocument, { theme, snapshot, draft, ...signed })), { footer: theme.footerText ?? `${snapshot.tax.documentTitle} ${snapshot.number}` });
}

/**
 * A quote for the template editor's preview: its latest sent revision, or
 * the draft as it stands.
 */
export async function previewData(ctx: RequestContext, id: string): Promise<QuoteDocData> {
  const companyId = requireCompany(ctx);
  const quote = await ownQuote(db, companyId, id);
  const { themeFor } = await import("@grid/block-templates");
  const theme = await themeFor(companyId);
  const revision = quote.status !== "DRAFT" ? quote.revisions.at(-1) : undefined;
  const sent = revision ? await db.quoteRevision.findUnique({ where: { id: revision.id }, select: { snapshot: true } }) : null;
  const snapshot = sent ? (sent.snapshot as unknown as QuoteSnapshot) : await buildSnapshot(companyId, id, ctx.userId, null);
  return { snapshot, draft: !revision, businessEmail: theme.email, businessPhone: theme.phone };
}

const pdfResponse = (pdf: Buffer, filename: string, download: boolean) =>
  new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/[^\w.\- ]/g, "")}"`,
      "cache-control": "private, no-store",
    },
  });

/** Which PDF of a quote: the signed copy, a sent revision, or (neither) the latest. */
export interface QuotePdfOptions {
  revisionId?: string | null;
  signed?: boolean;
}

/**
 * The PDF bytes: the signed copy, a sent revision's stored copy, an
 * uploaded quote's PDF, or a draft preview marked DRAFT.
 */
async function quotePdfFile(ctx: RequestContext, id: string, options: QuotePdfOptions) {
  const companyId = requireCompany(ctx);
  const quote = await ownQuote(db, companyId, id);
  if (options.signed) {
    const request = quote.signRequestId ? await db.signRequest.findUnique({ where: { id: quote.signRequestId } }) : null;
    if (!request?.signedPdfFileId) throw notFound("This quote wasn't signed online");
    const file = await db.storedFile.findUniqueOrThrow({ where: { id: request.signedPdfFileId } });
    return { pdf: await readStoredFile(file), filename: `${quote.number} signed.pdf`, label: "Signed copy", quote };
  }
  if (quote.uploadedFileId && !options.revisionId) {
    const file = await db.storedFile.findUniqueOrThrow({ where: { id: quote.uploadedFileId } });
    return { pdf: await readStoredFile(file), filename: file.originalName ?? `${quote.number}.pdf`, label: "Uploaded PDF", quote };
  }
  const revision = options.revisionId ? quote.revisions.find((revision) => revision.id === options.revisionId) : quote.status !== "DRAFT" ? quote.revisions.at(-1) : undefined;
  if (options.revisionId && !revision) throw notFound("That revision isn't on this quote");
  if (revision?.pdfFileId) {
    const file = await db.storedFile.findUniqueOrThrow({ where: { id: revision.pdfFileId } });
    return { pdf: await readStoredFile(file), filename: `${quote.number} Rev ${revision.label}.pdf`, label: `Rev ${revision.label}`, quote };
  }
  const snapshot = await buildSnapshot(companyId, id, ctx.userId, null);
  return { pdf: await renderQuotePdf(companyId, snapshot, true), filename: `${quote.number} draft.pdf`, label: "Draft preview", quote };
}

/** The PDF file itself (Download). */
export async function quotePdf(ctx: RequestContext, id: string, options: QuotePdfOptions & { download?: boolean } = {}) {
  const { pdf, filename } = await quotePdfFile(ctx, id, options);
  return pdfResponse(pdf, filename, !!options.download);
}

// ---------------------------------------------------------------------
// The PDF inside Grid: its pages as pictures, so it opens on its own page
// in the app instead of the phone's PDF app or a browser tab. Kept in
// <files>/.cache/quotes/pdf/<quoteId>/<key> (key = the PDF's fingerprint
// and the Quote PDFs level, Settings › Plans & PDFs: a changed draft or a
// changed level gets new pictures, an unchanged one reuses them).
// ---------------------------------------------------------------------

/** How many renders of one quote to keep (older drafts are cleared). */
const PDF_RENDERS_KEPT = 4;
const pdfFolder = (quoteId: string, key?: string) => (key ? cacheRoot("quotes", "pdf", quoteId, key) : cacheRoot("quotes", "pdf", quoteId));

export async function quotePdfPages(ctx: RequestContext, id: string, options: QuotePdfOptions = {}) {
  const { pdf, filename, label, quote } = await quotePdfFile(ctx, id, options);
  const { quotes: level } = await getRenderingSettings();
  const key = createHash("sha256").update(pdf).update(level).digest("hex").slice(0, 24);
  const folder = pdfFolder(id, key);
  let sizes = (await readFile(path.join(folder, "sizes.json"), "utf8").then((text) => JSON.parse(text) as [number, number][]).catch(() => null)) ?? null;
  if (!sizes) {
    const work = await mkdtemp(path.join(tmpdir(), "grid-quote-pdf-"));
    try {
      const file = path.join(work, "quote.pdf");
      await writeFile(file, pdf);
      sizes = await renderPdfPages(file, folder, { dpi: pageDpi(level, await pdfLongestSideInches(file)), timeoutMs: 2 * 60_000 });
      await writeFile(path.join(folder, "sizes.json"), JSON.stringify(sizes));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
    // Keep the newest few renders of this quote; drafts change as they're edited.
    const others = await readdir(pdfFolder(id), { withFileTypes: true }).catch(() => []);
    const dated = await Promise.all(
      others.filter((entry) => entry.isDirectory() && entry.name !== key).map(async (entry) => ({ name: entry.name, at: (await stat(pdfFolder(id, entry.name)).catch(() => null))?.mtimeMs ?? 0 })),
    );
    for (const old of dated.sort((first, second) => second.at - first.at).slice(PDF_RENDERS_KEPT - 1)) await rm(pdfFolder(id, old.name), { recursive: true, force: true });
  }
  return { key, pages: sizes, filename, label, number: quote.number, title: quote.title };
}

/** One page picture ("p2.jpg"). A key's pictures never change, so phones keep them. */
export async function quotePdfPageResponse(ctx: RequestContext, id: string, key: string, name: string) {
  if (!/^[0-9a-f]{24}$/.test(key) || !/^p\d{1,4}\.jpg$/.test(name)) throw notFound();
  await ownQuote(db, requireCompany(ctx), id);
  const full = path.join(pdfFolder(id, key), name);
  try {
    const stats = await stat(/*turbopackIgnore: true*/ full);
    return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ full)) as ReadableStream, {
      headers: { "content-type": "image/jpeg", "content-length": String(stats.size), "cache-control": "private, max-age=31536000, immutable" },
    });
  } catch {
    throw notFound();
  }
}

/** End of the quote's last valid day: links work until then. */
function linkExpiry(validUntil: Date) {
  const date = new Date(validUntil);
  date.setHours(23, 59, 59, 999);
  return date;
}

/**
 * Sends the draft: freezes it as the next revision with its PDF, makes
 * the customer's private link (when online acceptance is on and there's
 * an email address to send codes to), then emails it or records that
 * you'll send it yourself.
 */
export async function sendQuote(ctx: RequestContext, id: string, input: SendInput) {
  const companyId = requireCompany(ctx);
  const quote = await ownQuote(db, companyId, id);
  if (quote.uploadedFileId) throw conflict("This quote was made outside Grid. Send its PDF yourself.");
  if (quote.status !== "DRAFT") throw conflict("This quote has already been sent");
  if (!quote.lines.some((line) => !line.optional)) throw badRequest("Add at least one line before sending");
  if (input.how === "email" && !(await app().mail.configured({ companyId }))) {
    throw badRequest("Email isn't set up on this server yet (Settings › Email). Send the PDF yourself and mark it sent.");
  }
  const settings = await taxSettings(companyId);
  // One-time codes go to the address the quote went to (or the client's, if you send it yourself).
  const codeEmail = input.how === "email" ? input.to! : (quote.client?.email ?? null);
  const online = settings.onlineAccept && !!codeEmail && (await app().mail.configured({ companyId }));

  const label = String.fromCharCode(65 + quote.revisions.length); // A, B, C…
  // The sender's signature, kept with the revision so its PDF never changes.
  const signature = await (await import("@grid/block-templates/signatures")).freezeSignature(companyId, { userId: ctx.userId, designId: input.signatureDesignId ?? null });
  const snapshot = { ...(await buildSnapshot(companyId, id, ctx.userId, label)), acceptOnline: online, signature };
  const pdf = await renderQuotePdf(companyId, snapshot, false);
  const filename = `${quote.number} Rev ${label}.pdf`;

  const { revision, link } = await db.$transaction(async (tx) => {
    const file = await saveGeneratedFile(tx, { companyId, userId: ctx.userId, blockId: MOD, data: pdf, mime: "application/pdf", name: filename, ext: "pdf" });
    const revision = await tx.quoteRevision.create({
      data: { quoteId: id, label, snapshot: snapshot as unknown as Prisma.InputJsonValue, pdfFileId: file.id, sentById: ctx.userId, sentTo: input.how === "email" ? input.to! : null },
    });
    await tx.quote.update({ where: { id }, data: { status: "SENT", sentAt: new Date(), viewedAt: null, currentRevisionId: revision.id } });
    const { recordRendered } = await import("@grid/block-templates/documents");
    await recordRendered(tx, { companyId, docType: DOC_TYPE, recordId: revision.id, templateVersionId: snapshot.templateVersionId ?? null, fileId: file.id, userId: ctx.userId });
    let link: string | null = null;
    if (online) {
      const signRequest = await createSignRequest(tx, {
        companyId,
        blockId: MOD,
        docType: "quotes.acceptance",
        refId: id,
        revisionId: revision.id,
        recipientEmail: codeEmail!,
        docSha256: file.sha256,
        expiresAt: linkExpiry(quote.validUntil),
        createdById: ctx.userId,
      });
      link = signRequest.url("/q/");
    } else {
      await revokeSignRequests(tx, MOD, id, "A newer version was sent");
    }
    await event(tx, id, "SENT", ctx.userId, input.how === "email" ? `Emailed to ${input.to} (Rev ${label})` : `Marked sent (Rev ${label})`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Quote", entityId: id, action: "sent", diff: { revision: label, to: input.to ?? null, online } });
    return { revision, link };
  });

  if (input.how === "email") {
    const money = formatMoney(snapshot.totals.totalCents, snapshot.tax.currency, snapshot.tax.locale);
    const greeting = snapshot.client?.contactName || snapshot.client?.name || "there";
    const usualWords = `Please find attached our ${snapshot.tax.documentTitle.toLowerCase()} for ${quote.title}.`;
    await app().mail.send({
      to: input.to!,
      replyTo: snapshot.preparedBy.email,
      subject: `${snapshot.tax.documentTitle} ${quote.number}: ${quote.title}`,
      text:
        `Hi ${greeting},\n\n` +
        `${input.message || usualWords}\n\n` +
        `Total: ${money} incl. ${snapshot.tax.taxName}\nValid until: ${snapshot.validUntil}\n\n` +
        (link ? `View, accept and sign online:\n${link}\n\n` : "") +
        `Reply to this email with any questions.\n\n${snapshot.preparedBy.name}`,
      // When the client opens it (docs/business-email.md "Email tracking").
      track: { blockId: MOD, recordId: id, kind: `${snapshot.tax.documentTitle} ${quote.number} Rev ${label}`, projectId: quote.projectId, sentById: ctx.userId },
      // {signature}: the sender's, with the design they picked.
      signature: { userId: ctx.userId, designId: input.signatureDesignId ?? null },
      // The business's design for it (Settings › Email templates); the words above are the fallback.
      template: {
        type: "quotes.sentEmail",
        values: {
          client_name: snapshot.client?.name ?? null,
          client_first_name: firstName(snapshot.client?.contactName) ?? snapshot.client?.name ?? null,
          message: input.message || usualWords,
          sender_name: snapshot.preparedBy.name,
          sender_email: snapshot.preparedBy.email,
          document_title: snapshot.tax.documentTitle,
          quote_number: quote.number,
          quote_title: quote.title,
          quote_total: money,
          tax_name: snapshot.tax.taxName,
          valid_until: snapshot.validUntil,
          revision: label,
          view_link: link,
        },
      },
      attachments: [
        { filename, content: new Uint8Array(pdf), contentType: "application/pdf" },
        // T&C as their own file (docs/quotations-block.md "Terms & conditions files").
        ...(snapshot.termsFile?.placement === "SEPARATE"
          ? [{ filename: `${snapshot.termsFile.name.replace(/[^\w.\- &]/g, "")}.pdf`, content: new Uint8Array(await (await import("./terms")).termsBytes(snapshot.termsFile)), contentType: "application/pdf" }]
          : []),
      ],
    }, { companyId });
  }
  await emit("quotes.sent", { quoteId: id, revisionId: revision.id, projectId: quote.projectId, variation: !!quote.variationOfId }, ctx);
  return { id, revision: label, link };
}

/** Edit a sent quote: back to draft; the next send is the next revision. */
export async function reopenQuote(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const result = await db.$transaction(async (tx) => {
    const quote = await ownQuote(tx, companyId, id);
    if (quote.uploadedFileId) throw conflict("This quote was made outside Grid. Upload a new PDF instead.");
    if (quote.status !== "SENT" && quote.status !== "DECLINED" && quote.status !== "EXPIRED") throw conflict("Only a sent, declined or expired quote can be revised");
    await tx.quote.update({ where: { id }, data: { status: "DRAFT", declinedAt: null, declineReason: null, viewedAt: null } });
    await revokeSignRequests(tx, MOD, id, "Being revised");
    await event(tx, id, "REOPENED", ctx.userId, `Editing for Rev ${String.fromCharCode(65 + quote.revisions.length)}`);
    return { id, projectId: quote.projectId };
  });
  await emit("quotes.reopened", { quoteId: id, projectId: result.projectId }, ctx);
  return { id };
}

/** A site, building and floor this company can see (the building and floor are dropped if they're gone). */
async function placeFor(ctx: RequestContext, siteId: string, buildingId: string | null, levelId: string | null) {
  const site = await getSite(ctx, siteId);
  const building = buildingId ? site.buildings.find((candidate) => candidate.id === buildingId) : undefined;
  const level = building && levelId ? building.levels.find((candidate) => candidate.id === levelId) : undefined;
  return { siteId: site.id, address: site.address, addressParts: site.addressParts, buildingId: building?.id ?? null, levelId: level?.id ?? null };
}

/**
 * Makes the job for a quote: on the site, building and floor it was started
 * from, or else at its site address. Every quote gets one when it's started
 * (and old quotes from before Dec 2026 when the server starts).
 */
export async function makeJobFromQuote(
  ctx: RequestContext,
  /** The quote row (or a quote being started): its site address is read from the siteStreet, siteSuburb… columns (or split from siteAddress). */
  quote: { title: string; number?: string; siteAddress: string | null; clientId: string | null; siteId?: string | null; buildingId?: string | null; levelId?: string | null } & Record<string, unknown>,
) {
  const make = createProject;
  const references = quote.number ? [{ label: "Quote", value: quote.number }] : [];
  if (quote.siteId) {
    const place = await placeFor(ctx, quote.siteId, quote.buildingId ?? null, quote.levelId ?? null).catch(() => null);
    // The floor gone: the job covers the building. The building or site gone: use the address.
    if (place?.buildingId) {
      const companyId = requireCompany(ctx);
      const clientId = quote.clientId ? await requireClient(db, companyId, quote.clientId).then((client) => client.id, () => null) : null;
      const job = await make(ctx, {
        name: quote.title,
        clientId,
        siteId: place.siteId,
        covers: [{ buildingId: place.buildingId, levelId: place.levelId }],
        references,
      });
      return job.id;
    }
  }
  if (!quote.siteAddress) throw badRequest("Add the site address to the quote, so the job knows where it is");
  // The quote's client goes on the job, unless they've since been removed from the list.
  const companyId = requireCompany(ctx);
  const clientId = quote.clientId ? await requireClient(db, companyId, quote.clientId).then((client) => client.id, () => null) : null;
  const job = await make(ctx, {
    name: quote.title,
    clientId,
    address: addressFromPrefixedColumns(quote, "site"),
    references,
  });
  return job.id;
}

/**
 * Take-off from plans (phase 4c): the job whose plans this quote counts.
 * Every quote has a job now; an old quote without one (from before Dec
 * 2026, if the start-up move couldn't make it) gets one here.
 */
export async function startTakeoff(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const quote = await ownQuote(db, companyId, id);
  if (quote.projectId) return { projectId: quote.projectId, made: false };
  if (quote.uploadedFileId) throw conflict("This quote was made outside Grid, so it has no lines to take off into");
  if (quote.status === "ACCEPTED" || quote.status === "WITHDRAWN" || quote.status === "VOID") throw conflict("This quote has been answered");
  if (!quote.siteId && !quote.siteAddress) throw badRequest("Add the site address to the quote first, so the plans know where they're for");
  const projectId = await makeJobFromQuote(ctx, quote);
  await db.$transaction(async (tx) => {
    await tx.quote.update({ where: { id }, data: { projectId } });
    await keepMarkupContext(tx, companyId, id);
    await event(tx, id, "JOB_CREATED", ctx.userId, "Job made for the take-off");
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Quote", entityId: id, action: "takeoff_started", diff: { projectId } });
  });
  return { projectId, made: true };
}

/**
 * The client said yes by phone, email or in person, and you're recording
 * it (online signing is in public.ts). Its job shows Active from now on. An
 * old quote with no job (before Dec 2026) gets one made, unless asked not to.
 */
export async function acceptQuote(ctx: RequestContext, id: string, input: { note?: string; createJob: boolean }) {
  const companyId = requireCompany(ctx);
  const quote = await ownQuote(db, companyId, id);
  if (quote.status !== "SENT") throw conflict(quote.status === "DRAFT" ? "Send the quote before marking it accepted" : "This quote isn't waiting for an answer");

  let projectId = quote.projectId;
  if (!projectId && input.createJob) projectId = await makeJobFromQuote(ctx, quote);
  await db.$transaction(async (tx) => {
    await revokeSignRequests(tx, MOD, id, "Accepted another way");
    await tx.quote.update({
      where: { id },
      data: { status: "ACCEPTED", acceptedAt: new Date(), acceptedHow: "RECORDED_BY_STAFF", acceptedNote: input.note ?? null, projectId },
    });
    await event(tx, id, "ACCEPTED", ctx.userId, input.note ? `Recorded by staff: ${input.note}` : "Recorded by staff");
    if (projectId && !quote.projectId) await event(tx, id, "JOB_CREATED", ctx.userId);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Quote", entityId: id, action: "accepted", diff: { how: "RECORDED_BY_STAFF", projectId } });
  });
  await emit("quotes.accepted", { quoteId: id, projectId }, ctx);
  return { id, projectId };
}

export async function declineQuote(ctx: RequestContext, id: string, reason?: string) {
  const companyId = requireCompany(ctx);
  const answered = await db.$transaction(async (tx) => {
    const quote = await ownQuote(tx, companyId, id);
    if (quote.status !== "SENT") throw conflict("This quote isn't waiting for an answer");
    await tx.quote.update({ where: { id }, data: { status: "DECLINED", declinedAt: new Date(), declineReason: reason ?? null } });
    await revokeSignRequests(tx, MOD, id, "Declined another way");
    await event(tx, id, "DECLINED", ctx.userId, reason);
    return { projectId: quote.projectId, variation: !!quote.variationOfId };
  });
  // `variation`: a Variation's answer doesn't move its job back (Jobs listens).
  await emit("quotes.declined", { quoteId: id, ...answered }, ctx);
  return { id };
}

export async function withdrawQuote(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const answered = await db.$transaction(async (tx) => {
    const quote = await ownQuote(tx, companyId, id);
    if (quote.status !== "SENT" && quote.status !== "DRAFT") throw conflict("This quote can't be withdrawn now");
    await tx.quote.update({ where: { id }, data: { status: "WITHDRAWN" } });
    await revokeSignRequests(tx, MOD, id, "Withdrawn");
    await event(tx, id, "WITHDRAWN", ctx.userId);
    return { projectId: quote.projectId, variation: !!quote.variationOfId };
  });
  await emit("quotes.withdrawn", { quoteId: id, ...answered }, ctx);
  return { id };
}

/** What "Void and redo" leaves behind: the new draft gets its own number, history and answer. */
const NOT_COPIED_ON_REDO = new Set([
  "id", "number", "status", "createdAt", "updatedAt", "createdById", "validUntil",
  "sentAt", "viewedAt", "acceptedAt", "acceptedHow", "acceptedNote", "acceptedOptions", "signRequestId",
  "declinedAt", "declineReason", "voidedAt", "voidReason", "redoOfId", "currentRevisionId",
  "deletedAt", "deletedById", "uploadedFileId", "uploadedTotal",
  "variationNumber", "lastVariationNumber", "completedAt",
  "lines", "revisions", "events", "client",
]);

/**
 * Void an accepted quote: the client pulled out, or it was accepted by
 * mistake (docs/quotations-block.md "Voiding a quote"). Only an accepted
 * quote: a sent one is withdrawn instead. Not while an invoice that isn't
 * voided was made from it. Its job stays as it is; the quote drops out of
 * totals, earnings and the handover list, and is kept as a record (Delete
 * sends it to Recently deleted). With `redo`, a new draft copy is made with
 * the next quote number, to change and send again.
 */
export async function voidQuote(ctx: RequestContext, id: string, input: { reason: string | null; redo: boolean }) {
  const companyId = requireCompany(ctx);
  const current = await ownQuote(db, companyId, id);
  if (current.status === "VOID") throw conflict("This quote is already voided");
  if (current.status !== "ACCEPTED") throw conflict(current.status === "SENT" ? "A sent quote is withdrawn, not voided." : "Only an accepted quote can be voided.");
  // Invoices answer through their inUse hook (voided invoices don't count).
  await refuseWhileUsed({ companyId, entityType: "Quote", entityId: id }, current.number, { after: "Void those first, then try again." });
  const result = await db.$transaction(async (tx) => {
    const quote = await ownQuote(tx, companyId, id);
    if (quote.status !== "ACCEPTED") throw conflict("Only an accepted quote can be voided.");
    await tx.quote.update({ where: { id }, data: { status: "VOID", voidedAt: new Date(), voidReason: input.reason } });
    await revokeSignRequests(tx, MOD, id, "Voided");
    await event(tx, id, "VOIDED", ctx.userId, input.reason);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: quote.projectId, entityType: "Quote", entityId: id, action: "voided", diff: { number: quote.number, reason: input.reason } });
    if (!input.redo) return { projectId: quote.projectId, redoId: null };
    const settings = await taxSettings(companyId, tx);
    // Everything about the quote but its number, answer, history and lines (copied below).
    const kept = Object.fromEntries(Object.entries(quote).filter(([key]) => !NOT_COPIED_ON_REDO.has(key)));
    // A database null can't be written back as-is into a Json column: leave it out.
    if (kept.markupContext == null) delete kept.markupContext;
    const redo = await tx.quote.create({
      data: {
        ...(kept as Omit<Prisma.QuoteUncheckedCreateInput, "number" | "createdById">),
        // A voided variation's redo is the main quote's next variation (Q-1040-V3), else the next quote number.
        ...(quote.variationOfId ? await nextVariation(tx, companyId, quote.variationOfId) : { number: await nextNumber(tx, companyId, settings.quotePrefix) }),
        validUntil: new Date(Date.now() + settings.validityDays * 86_400_000),
        redoOfId: quote.id,
        createdById: ctx.userId,
        lines: { create: quote.lines.map(({ id: _lineId, quoteId: _quoteId, standards, ...line }) => ({ ...line, standards: (standards ?? []) as unknown as Prisma.InputJsonValue })) },
      },
    });
    // Keeps the voided quote's markups (it's the same work), unless it had none.
    await keepMarkupContext(tx, companyId, redo.id);
    await event(tx, redo.id, "REDO", ctx.userId, `Redoing ${quote.number}`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: quote.projectId, entityType: "Quote", entityId: redo.id, action: "created", diff: { number: redo.number, redoOf: quote.number } });
    return { projectId: quote.projectId, redoId: redo.id };
  });
  await emit("quotes.voided", { quoteId: id, projectId: result.projectId, variation: !!current.variationOfId }, ctx);
  return { id, redoId: result.redoId };
}

/** /api/files asks this before handing over a quote PDF (sent revisions, and uploaded quotes). */
export async function canReadQuoteFile(ctx: RequestContext, fileId: string) {
  if (!ctx.companyId || !ctx.permissions.has("quotes.view")) return false;
  const revision = await db.quoteRevision.findFirst({ where: { pdfFileId: fileId, quote: { companyId: ctx.companyId } } });
  if (revision) return true;
  if (await db.quote.findFirst({ where: { uploadedFileId: fileId, companyId: ctx.companyId } })) return true;
  return (await import("./terms")).canReadTermsFile(ctx, fileId);
}

/**
 * A quote made outside Grid: its PDF plus the few details Grid needs to
 * track it (number, client, total, address). Waiting for an answer, or
 * already accepted (e.g. attached to a job that's under way). Accepting it
 * later makes the job, the same as a Grid quote.
 */
export async function uploadQuote(ctx: RequestContext, input: UploadQuoteInput) {
  const companyId = requireCompany(ctx);
  // Attached to a job: it must be one you can see; it fills in the address.
  const job = input.projectId ? await getProject(ctx, input.projectId) : null;
  if (job) await assertRoomForMainQuote(db, companyId, job.id);
  // At a site you picked (not for a job, which already says where).
  const place = !job && input.siteId ? await placeFor(ctx, input.siteId, input.buildingId ?? null, input.levelId ?? null) : null;
  // Every quote is on a job: uploaded from the Quotes list, one is made for it first.
  let projectId = job?.id ?? null;
  if (!projectId) {
    const client = input.clientId ? await requireClient(db, companyId, input.clientId) : null;
    const address = input.siteAddress ?? place?.addressParts ?? client?.addressParts ?? null;
    if (!place && !address) throw badRequest("Add the site address, so the job for this quote knows where it is");
    projectId = await makeJobFromQuote(ctx, {
      title: input.title,
      clientId: client?.id ?? null,
      ...siteAddressColumns(address),
      siteId: place?.siteId ?? null,
      buildingId: place?.buildingId ?? null,
      levelId: place?.levelId ?? null,
    });
  }
  const sentAt = input.sentOn ? new Date(`${input.sentOn}T12:00:00`) : new Date();
  const quote = await db.$transaction(async (tx) => {
    await assertRoomForMainQuote(tx, companyId, projectId);
    const settings = await taxSettings(companyId, tx);
    const client = input.clientId ? await requireClient(tx, companyId, input.clientId) : null;
    const number = input.number || (await nextNumber(tx, companyId, settings.quotePrefix));
    if (await tx.quote.findFirst({ where: { companyId, number } })) throw conflict(`There's already a quote ${number}. Use a different number.`);
    await attachFile(tx, input.fileId, { companyId, userId: ctx.userId, blockId: MOD });
    const accepted = input.status === "ACCEPTED";
    const quote = await tx.quote.create({
      data: {
        companyId,
        number,
        title: input.title,
        clientId: client?.id ?? null,
        ...siteAddressColumns(input.siteAddress ?? job?.site.addressParts ?? place?.addressParts ?? client?.addressParts ?? null),
        projectId,
        siteId: place?.siteId ?? null,
        buildingId: place?.buildingId ?? null,
        levelId: place?.levelId ?? null,
        status: accepted ? "ACCEPTED" : "SENT",
        pricesIncludeTax: true,
        validUntil: new Date(sentAt.getTime() + settings.validityDays * 86_400_000),
        sentAt,
        createdById: ctx.userId,
        uploadedFileId: input.fileId,
        uploadedTotal: input.total ?? null,
        ...(accepted ? { acceptedAt: new Date(), acceptedHow: "RECORDED_BY_STAFF" } : {}),
      },
    });
    await event(tx, quote.id, "CREATED", ctx.userId, "Uploaded a PDF made outside Grid");
    if (accepted) await event(tx, quote.id, "ACCEPTED", ctx.userId, "Recorded when uploaded");
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId,
      entityType: "Quote",
      entityId: quote.id,
      action: "uploaded",
      diff: { number, title: input.title, total: input.total ?? null, status: quote.status },
    });
    return quote;
  });
  await emit("quotes.created", { quoteId: quote.id, projectId }, ctx);
  // It's already with the client (or accepted): the job moves along like a quote sent from Grid.
  await emit(quote.status === "ACCEPTED" ? "quotes.accepted" : "quotes.sent", { quoteId: quote.id, projectId }, ctx);
  return { id: quote.id, number: quote.number, projectId };
}

/** The quote a job came from (job page panel). */
export async function quoteForJob(ctx: RequestContext, projectId: string) {
  const companyId = requireCompany(ctx);
  const quote = await db.quote.findFirst({ where: { companyId, projectId, deletedAt: null, variationOfId: null }, include: { lines: true }, orderBy: { createdAt: "desc" } });
  if (!quote) return null;
  const settings = await taxSettings(companyId);
  const totals = calculate(linesForMaths(quote.lines), mathSettings(quote, settings));
  const agreed = (await acceptedTotals([quote])).get(quote.currentRevisionId ?? "");
  const total = quote.uploadedTotal != null ? cents(quote.uploadedTotal)! : (agreed ?? totals.totalCents);
  return { id: quote.id, number: quote.number, status: quote.status, total: formatMoney(total, settings.currency, settings.locale) };
}

/**
 * The job's Quote card (docs/stage-2-projects.md "Job first, then quote"):
 * every quote on the job, newest first, and whether a new main quote can be
 * started (only when none is a draft, with the client, or accepted).
 */
export async function quotesForJob(ctx: RequestContext, projectId: string) {
  const companyId = requireCompany(ctx);
  const rows = await db.quote.findMany({ where: { companyId, projectId, deletedAt: null }, include: { lines: true }, orderBy: { createdAt: "desc" } });
  const settings = await taxSettings(companyId);
  const agreed = await acceptedTotals(rows);
  const shown = (quote: (typeof rows)[number]) => {
    const totals = calculate(linesForMaths(quote.lines), mathSettings(quote, settings));
    const total = quote.uploadedTotal != null ? cents(quote.uploadedTotal)! : (agreed.get(quote.currentRevisionId ?? "") ?? totals.totalCents);
    return {
      id: quote.id,
      number: quote.number,
      title: quote.title,
      status: quote.status,
      viewed: !!quote.viewedAt,
      uploaded: !!quote.uploadedFileId,
      total: formatMoney(total, settings.currency, settings.locale),
    };
  };
  // Main quotes, newest first, each with its Variations under it (oldest first: V1, V2…).
  const mains = rows.filter((quote) => !quote.variationOfId);
  const quotes = mains.map((main) => ({
    ...shown(main),
    variations: rows
      .filter((quote) => quote.variationOfId === main.id)
      .sort((first, second) => (first.variationNumber ?? 0) - (second.variationNumber ?? 0))
      .map(shown),
  }));
  // Variations whose main quote has been deleted still show, on their own.
  const orphans = rows.filter((quote) => quote.variationOfId && !mains.some((main) => main.id === quote.variationOfId)).map((quote) => ({ ...shown(quote), variations: [] }));
  const live = mains.find((quote) => (LIVE_MAIN as readonly string[]).includes(quote.status));
  return {
    quotes: [...quotes, ...orphans],
    canStartMain: !live,
    // A Variation needs a main quote that has gone to the client or been accepted.
    variationOf: live && (live.status === "SENT" || live.status === "ACCEPTED") ? { id: live.id, number: live.number } : null,
  };
}

// ---------------------------------------------------------------------
// Variations (docs/quotations-block.md "Variations")
// ---------------------------------------------------------------------

/** The main quote's next variation number and its shown number (Q-1040-V2). Never reused. */
async function nextVariation(tx: Tx, companyId: string, mainId: string) {
  const main = await tx.quote.update({ where: { id: mainId }, data: { lastVariationNumber: { increment: 1 } }, select: { number: true, lastVariationNumber: true, companyId: true } });
  if (main.companyId !== companyId) throw notFound("Quote not found");
  return { variationNumber: main.lastVariationNumber, number: `${main.number}-V${main.lastVariationNumber}` };
}

/**
 * Starts a Variation of a job's main quote: a quote of its own on the same
 * job, client and address, numbered under the main one (Q-1040-V1). The main
 * quote must have gone to the client or been accepted (decided Dec 2026;
 * before that, changes are just edits to the draft). A variation of a
 * variation is a variation of its main quote.
 */
export async function createVariation(ctx: RequestContext, quoteId: string, input: { title?: string | null } = {}) {
  const companyId = requireCompany(ctx);
  if (!ctx.permissions.has("quotes.create")) throw forbidden("You can't write quotes");
  const asked = await ownQuote(db, companyId, quoteId);
  const main = asked.variationOfId ? await ownQuote(db, companyId, asked.variationOfId) : asked;
  if (main.status !== "SENT" && main.status !== "ACCEPTED") {
    throw conflict(main.status === "DRAFT" ? `${main.number} is still a draft: change it instead. Variations are for after it's gone to the client.` : `${main.number} isn't with the client or accepted, so it can't have variations.`);
  }
  if (!main.projectId) throw conflict("This quote isn't on a job");
  const job = await getProject(ctx, main.projectId);
  if (job.archivedAt) throw badRequest("This job is archived: restore it to add a variation");
  const variation = await db.$transaction(async (tx) => {
    const settings = await taxSettings(companyId, tx);
    const numbering = await nextVariation(tx, companyId, main.id);
    const created = await tx.quote.create({
      data: {
        companyId,
        ...numbering,
        variationOfId: main.id,
        title: input.title?.trim() || `Variation to ${main.title}`,
        clientId: main.clientId,
        siteAddress: main.siteAddress,
        siteStreet: main.siteStreet,
        siteSuburb: main.siteSuburb,
        siteState: main.siteState,
        sitePostcode: main.sitePostcode,
        siteCountry: main.siteCountry,
        sitePlaceId: main.sitePlaceId,
        siteLatitude: main.siteLatitude,
        siteLongitude: main.siteLongitude,
        siteId: main.siteId,
        buildingId: main.buildingId,
        levelId: main.levelId,
        projectId: main.projectId,
        templateId: main.templateId,
        termsChoice: main.termsChoice,
        termsDocId: main.termsDocId,
        termsPlacement: main.termsPlacement,
        pricesIncludeTax: settings.pricesIncludeTax,
        validUntil: new Date(Date.now() + settings.validityDays * 86_400_000),
        terms: settings.defaultTerms,
        createdById: ctx.userId,
      },
    });
    await event(tx, created.id, "CREATED", ctx.userId, `Variation of ${main.number}`);
    await event(tx, main.id, "VARIATION", ctx.userId, `${created.number} started`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: main.projectId, entityType: "Quote", entityId: created.id, action: "created", diff: { number: created.number, title: created.title, variationOf: main.number } });
    await keepMarkupContext(tx, companyId, created.id);
    return created;
  });
  await emit("quotes.created", { quoteId: variation.id, projectId: main.projectId }, ctx);
  return { id: variation.id, number: variation.number, projectId: main.projectId };
}

/** Price list items by id, removed ones too (marked), for the kits Block's prices and warnings. */
export async function priceItemsByIds(companyId: string, ids: string[]) {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map<string, PriceItemPrice>();
  const rows = await db.priceItem.findMany({ where: { companyId, id: { in: unique } }, select: { id: true, kind: true, name: true, unit: true, cost: true, sell: true, taxCodeId: true, deletedAt: true } });
  return new Map(rows.map((row) => [row.id, { id: row.id, kind: row.kind, name: row.name, unit: row.unit, costCents: cents(row.cost), sellCents: cents(row.sell)!, taxCodeId: row.taxCodeId, removed: !!row.deletedAt }]));
}

export interface PriceItemPrice {
  id: string;
  kind: "LABOUR" | "MATERIAL" | "SET";
  name: string;
  unit: string;
  /** Ex tax, cents. */
  costCents: number | null;
  sellCents: number;
  taxCodeId: string | null;
  /** Taken off the price list: a Kit using it needs another item. */
  removed: boolean;
}
