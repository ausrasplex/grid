// Worker Assets (docs/worker-assets-block.md): a worker's own tools and
// gear, laid out like Docket's Fixtures. Each belongs to the person, so
// everything here is scoped to ctx.userId, never a business (like the
// Wallet). No business can see them.
//   - Details: name, category, make, model, serial, store, dates, prices, photo
//   - Parts: the batteries, charger and case that come with a drill
//   - Works with: two tools used together (a battery and every tool it fits)
//   - Lent to: who has it now, and a short history
//   - Manuals, links and documents, shared by copies of the same model
//   - Duplicate, Archive, and the QR tag with New tag
// Service (servicing.ts) and price tracking (prices.ts) have their own files.

import "server-only";
import { badRequest, notFound, type CleanupItem, type RequestContext } from "@grid/core";
import { attachFile, audit, db, ensureRouteCode, findRouteCode, purgeStoredFile, storedBytes, type Tx } from "@grid/db";
import { categoryOf, COMMON_MAKES } from "./categories";
import { loanText, serviceChip, today, warrantyState, type Due, type WarrantyState } from "./dates";
import type { AssetInput, DocumentInput, LendInput, PartInput, SettingsInput } from "./validation";

export const BLOCK_ID = "workerassets";
export const ENTITY_TYPE = "WorkerAsset";

const dayOf = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const asDate = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`) : null);
const moneyText = (amount: { toString(): string } | null) => (amount === null ? null : amount.toString());

/** Kinds filed to every copy of the same model. */
export const SHARED_KINDS = ["MANUAL", "WARRANTY", "LINK"] as const;
const isShared = (kind: string) => (SHARED_KINDS as readonly string[]).includes(kind);

export interface WorkerAssetView {
  id: string;
  number: number;
  name: string;
  category: string;
  categoryName: string;
  categoryIcon: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  productUrl: string | null;
  store: string | null;
  purchasedOn: string | null;
  warrantyEndsOn: string | null;
  warranty: WarrantyState;
  purchasePrice: string | null;
  replacementValue: string | null;
  replacementFromPrices: boolean;
  photoFileId: string | null;
  notes: string | null;
  partsEnabled: boolean;
  serviceEnabled: boolean;
  docSetId: string | null;
  tagCode: string;
  lentTo: string | null;
  lentOn: string | null;
  lentDueBack: string | null;
  /** "Lent to Dave · back Fri 4 Dec", or null when it's with you. */
  loan: { text: string; late: boolean } | null;
  /** A chip when a must-pass test is close or late (only with Service on). */
  serviceDue: Due | null;
  archived: boolean;
  partCount: number;
  createdAt: Date;
}

type AssetRow = Awaited<ReturnType<typeof db.workerAsset.findFirstOrThrow>> & { _count?: { parts: number } };

function view(row: AssetRow, todayIs = today()): WorkerAssetView {
  const category = categoryOf(row.category);
  const lentDueBack = dayOf(row.lentDueBack);
  return {
    id: row.id,
    number: row.number,
    name: row.name,
    category: category.id,
    categoryName: category.name,
    categoryIcon: category.icon,
    make: row.make,
    model: row.model,
    serial: row.serial,
    productUrl: row.productUrl,
    store: row.store,
    purchasedOn: dayOf(row.purchasedOn),
    warrantyEndsOn: dayOf(row.warrantyEndsOn),
    warranty: warrantyState(dayOf(row.warrantyEndsOn), todayIs),
    purchasePrice: moneyText(row.purchasePrice),
    replacementValue: moneyText(row.replacementValue),
    replacementFromPrices: row.replacementFromPrices,
    photoFileId: row.photoFileId,
    notes: row.notes,
    partsEnabled: row.partsEnabled,
    serviceEnabled: row.serviceEnabled,
    docSetId: row.docSetId,
    tagCode: row.tagCode,
    lentTo: row.lentTo,
    lentOn: dayOf(row.lentOn),
    lentDueBack,
    loan: row.lentTo ? loanText(row.lentTo, lentDueBack, todayIs) : null,
    serviceDue: row.serviceEnabled ? serviceChip(dayOf(row.nextServiceDue), todayIs) : null,
    archived: !!row.archivedAt,
    partCount: row._count?.parts ?? 0,
    createdAt: row.createdAt,
  };
}

/** One of your own, or not found (never says whether someone else's exists). */
export async function ownAsset(tx: Tx, ctx: RequestContext, id: string) {
  const row = await tx.workerAsset.findFirst({ where: { id, ownerUserId: ctx.userId, deletedAt: null } });
  if (!row) throw notFound("Tool not found");
  return row;
}

/**
 * Photos and files are the worker's own (uploaded with /api/files?for=me):
 * kept with the person, never on a business, whichever one they're working in.
 */
async function attachToBlock(tx: Tx, ctx: RequestContext, fileId: string) {
  await attachFile(tx, fileId, { companyId: null, userId: ctx.userId, blockId: BLOCK_ID });
}

// ─── The list and one tool ──────────────────────────────────────────────

export async function myAssets(ctx: RequestContext, options: { archived?: boolean } = {}): Promise<WorkerAssetView[]> {
  const rows = await db.workerAsset.findMany({
    where: { ownerUserId: ctx.userId, deletedAt: null, archivedAt: options.archived ? { not: null } : null },
    include: { _count: { select: { parts: { where: { deletedAt: null } } } } },
    orderBy: [{ number: "asc" }],
  });
  const todayIs = today();
  return rows.map((row) => view(row, todayIs));
}

export async function getAsset(ctx: RequestContext, id: string): Promise<WorkerAssetView> {
  const row = await db.workerAsset.findFirst({ where: { id, ownerUserId: ctx.userId, deletedAt: null }, include: { _count: { select: { parts: { where: { deletedAt: null } } } } } });
  if (!row) throw notFound("Tool not found");
  return view(row);
}

/** The next free number for you ("Tool No. 13"), worked out under a lock so two adds can't take the same one. */
async function nextNumber(tx: Tx, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workerassets:number:${userId}`}))`;
  const last = await tx.workerAsset.aggregate({ where: { ownerUserId: userId }, _max: { number: true } });
  return (last._max.number ?? 0) + 1;
}

function detailFields(input: AssetInput) {
  return {
    name: input.name,
    category: input.category,
    make: input.make,
    model: input.model,
    serial: input.serial,
    productUrl: input.productUrl,
    store: input.store,
    purchasedOn: asDate(input.purchasedOn),
    warrantyEndsOn: asDate(input.warrantyEndsOn),
    purchasePrice: input.purchasePrice,
    replacementValue: input.replacementValue,
    notes: input.notes,
    ...(input.replacementFromPrices !== undefined ? { replacementFromPrices: input.replacementFromPrices } : {}),
    ...(input.serviceEnabled !== undefined ? { serviceEnabled: input.serviceEnabled } : {}),
  };
}

/** Adds a tool (with its QR tag) or changes one. Returns its id. */
export async function saveAsset(ctx: RequestContext, id: string | null, input: AssetInput): Promise<{ id: string }> {
  return db.$transaction(async (tx) => {
    if (!id) {
      const assetId = crypto.randomUUID();
      const number = await nextNumber(tx, ctx.userId);
      const tagCode = await ensureRouteCode(tx, { blockId: BLOCK_ID, entityType: ENTITY_TYPE, entityId: assetId, companyId: null, createdById: ctx.userId });
      if (input.photoFileId) await attachToBlock(tx, ctx, input.photoFileId);
      await tx.workerAsset.create({ data: { id: assetId, ownerUserId: ctx.userId, number, tagCode, photoFileId: input.photoFileId, partsEnabled: input.partsEnabled ?? false, ...detailFields(input) } });
      await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: assetId, action: "added", diff: { number, name: input.name } });
      return { id: assetId };
    }
    const before = await ownAsset(tx, ctx, id);
    if (input.photoFileId !== before.photoFileId) {
      if (input.photoFileId) await attachToBlock(tx, ctx, input.photoFileId);
      if (before.photoFileId) await purgeStoredFile(tx, before.photoFileId);
    }
    let partsEnabled = input.partsEnabled ?? before.partsEnabled;
    // Parts stays on while it has any.
    if (!partsEnabled && (await tx.workerAssetPart.count({ where: { assetId: id, deletedAt: null } }))) partsEnabled = true;
    await tx.workerAsset.update({ where: { id }, data: { ...detailFields(input), photoFileId: input.photoFileId, partsEnabled } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: id, action: "updated", diff: { number: before.number, name: input.name } });
    return { id };
  });
}

/** Switches a section on or off (Parts can't go off while it has parts), or the replacement cost following the shops. */
export async function setSections(ctx: RequestContext, id: string, sections: { partsEnabled?: boolean; serviceEnabled?: boolean; replacementFromPrices?: boolean }) {
  await db.$transaction(async (tx) => {
    const before = await ownAsset(tx, ctx, id);
    if (sections.partsEnabled === false && (await tx.workerAssetPart.count({ where: { assetId: id, deletedAt: null } }))) throw badRequest("Remove its parts first, then switch Parts off");
    await tx.workerAsset.update({ where: { id }, data: sections });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: id, action: "updated", diff: { number: before.number, ...sections } });
  });
  return getAsset(ctx, id);
}

/** Off the list (sold, worn out, given away), with its history kept; or back on it. */
export async function setArchived(ctx: RequestContext, id: string, archived: boolean) {
  await db.$transaction(async (tx) => {
    const before = await ownAsset(tx, ctx, id);
    await tx.workerAsset.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: id, action: archived ? "archived" : "restored", diff: { number: before.number, name: before.name } });
  });
  return getAsset(ctx, id);
}

/**
 * Deleted for good: its photos and files go now, its tag stops working, and
 * the manuals, warranties and links its copies share move to a copy.
 */
export async function deleteAsset(ctx: RequestContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await ownAsset(tx, ctx, id);
    const heir = before.docSetId ? await tx.workerAsset.findFirst({ where: { ownerUserId: ctx.userId, docSetId: before.docSetId, deletedAt: null, id: { not: id } }, select: { id: true } }) : null;
    if (heir) await tx.workerAssetDocument.updateMany({ where: { assetId: id, partId: null, deletedAt: null, kind: { in: [...SHARED_KINDS] } }, data: { assetId: heir.id } });
    const documents = await tx.workerAssetDocument.findMany({ where: { assetId: id, deletedAt: null }, select: { fileId: true } });
    const parts = await tx.workerAssetPart.findMany({ where: { assetId: id, deletedAt: null }, select: { photoFileId: true } });
    for (const fileId of [before.photoFileId, ...documents.map((document) => document.fileId), ...parts.map((part) => part.photoFileId)]) if (fileId) await purgeStoredFile(tx, fileId);
    await tx.workerAssetDocument.updateMany({ where: { assetId: id, deletedAt: null }, data: { deletedAt: new Date(), fileId: null } });
    await tx.workerAssetPart.updateMany({ where: { assetId: id, deletedAt: null }, data: { deletedAt: new Date(), photoFileId: null } });
    await tx.workerAssetLink.deleteMany({ where: { OR: [{ aId: id }, { bId: id }] } });
    await tx.routeCode.updateMany({ where: { entityType: ENTITY_TYPE, entityId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.workerAsset.update({ where: { id }, data: { deletedAt: new Date(), photoFileId: null } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: id, action: "deleted", diff: { number: before.number, name: before.name } });
  });
  return { ok: true };
}

/** A new QR code: the old sticker stops working (a tag that was copied, or a tool that was sold). */
export async function newTag(ctx: RequestContext, id: string) {
  await db.$transaction(async (tx) => {
    const before = await ownAsset(tx, ctx, id);
    await tx.routeCode.updateMany({ where: { entityType: ENTITY_TYPE, entityId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    const tagCode = await ensureRouteCode(tx, { blockId: BLOCK_ID, entityType: ENTITY_TYPE, entityId: id, companyId: null, createdById: ctx.userId });
    await tx.workerAsset.update({ where: { id }, data: { tagCode } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: id, action: "new tag", diff: { number: before.number, before: before.tagCode, after: tagCode } });
  });
  return getAsset(ctx, id);
}

/**
 * Copies of the same model: each gets your next number, its own QR tag and
 * no serial. Details and parts are copied; manuals, warranties and links
 * are shared (docSetId). Photos, loans, the service log and prices stay with the original.
 */
export async function duplicate(ctx: RequestContext, id: string, copies: number) {
  const original = await db.workerAsset.findFirst({ where: { id, ownerUserId: ctx.userId, deletedAt: null }, include: { parts: { where: { deletedAt: null }, orderBy: { sort: "asc" } }, routines: { where: { deletedAt: null } } } });
  if (!original) throw notFound("Tool not found");
  const made = await db.$transaction(async (tx) => {
    const docSetId = original.docSetId ?? crypto.randomUUID();
    if (!original.docSetId) await tx.workerAsset.update({ where: { id }, data: { docSetId } });
    let number = (await nextNumber(tx, ctx.userId)) - 1;
    const numbers: number[] = [];
    for (let copy = 0; copy < copies; copy++) {
      const copyId = crypto.randomUUID();
      number += 1;
      const tagCode = await ensureRouteCode(tx, { blockId: BLOCK_ID, entityType: ENTITY_TYPE, entityId: copyId, companyId: null, createdById: ctx.userId });
      await tx.workerAsset.create({
        data: {
          id: copyId,
          ownerUserId: ctx.userId,
          number,
          tagCode,
          docSetId,
          name: original.name,
          category: original.category,
          make: original.make,
          model: original.model,
          productUrl: original.productUrl,
          store: original.store,
          purchasedOn: original.purchasedOn,
          warrantyEndsOn: original.warrantyEndsOn,
          purchasePrice: original.purchasePrice,
          replacementValue: original.replacementValue,
          notes: original.notes,
          partsEnabled: original.partsEnabled,
          serviceEnabled: original.serviceEnabled,
        },
      });
      for (const part of original.parts) {
        await tx.workerAssetPart.create({ data: { assetId: copyId, name: part.name, make: part.make, model: part.model, warrantyEndsOn: part.warrantyEndsOn, notes: part.notes, sort: part.sort } });
      }
      for (const routine of original.routines) {
        await tx.workerAssetRoutine.create({ data: { assetId: copyId, name: routine.name, everyMonths: routine.everyMonths, mustPass: routine.mustPass, notes: routine.notes, sort: routine.sort } });
      }
      numbers.push(number);
    }
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: id, action: "duplicated", diff: { number: original.number, copies: numbers } });
    return numbers;
  });
  return { numbers: made };
}

/**
 * The makes to suggest as you type (Docket's brand chips): the ones on your
 * own tools and parts first, most used first, then common tool brands. Each
 * once, whatever its case.
 */
export async function myMakes(ctx: RequestContext): Promise<string[]> {
  const [tools, parts] = await Promise.all([
    db.workerAsset.groupBy({ by: ["make"], where: { ownerUserId: ctx.userId, deletedAt: null, make: { not: null } }, _count: { make: true } }),
    db.workerAssetPart.groupBy({ by: ["make"], where: { deletedAt: null, make: { not: null }, asset: { ownerUserId: ctx.userId, deletedAt: null } }, _count: { make: true } }),
  ]);
  const uses = new Map<string, { name: string; count: number }>();
  for (const row of [...tools, ...parts]) {
    const name = row.make!.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const before = uses.get(key);
    uses.set(key, { name: before?.name ?? name, count: (before?.count ?? 0) + row._count.make });
  }
  const yours = [...uses.values()].sort((first, second) => second.count - first.count || first.name.localeCompare(second.name)).map((entry) => entry.name);
  return [...yours, ...COMMON_MAKES.filter((make) => !uses.has(make.toLowerCase()))];
}

// ─── Parts ──────────────────────────────────────────────────────────────

export interface PartView {
  id: string;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  warrantyEndsOn: string | null;
  warranty: WarrantyState;
  photoFileId: string | null;
  notes: string | null;
}

export async function partsFor(ctx: RequestContext, assetId: string): Promise<PartView[]> {
  await ownAsset(db, ctx, assetId);
  const rows = await db.workerAssetPart.findMany({ where: { assetId, deletedAt: null }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
  const todayIs = today();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    make: row.make,
    model: row.model,
    serial: row.serial,
    warrantyEndsOn: dayOf(row.warrantyEndsOn),
    warranty: warrantyState(dayOf(row.warrantyEndsOn), todayIs),
    photoFileId: row.photoFileId,
    notes: row.notes,
  }));
}

export async function savePart(ctx: RequestContext, assetId: string, id: string | null, input: PartInput) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const before = id ? await tx.workerAssetPart.findFirst({ where: { id, assetId, deletedAt: null } }) : null;
    if (id && !before) throw notFound("That part isn't there any more");
    if (input.photoFileId && input.photoFileId !== before?.photoFileId) await attachToBlock(tx, ctx, input.photoFileId);
    if (before?.photoFileId && before.photoFileId !== input.photoFileId) await purgeStoredFile(tx, before.photoFileId);
    const data = { name: input.name, make: input.make, model: input.model, serial: input.serial, warrantyEndsOn: asDate(input.warrantyEndsOn), photoFileId: input.photoFileId, notes: input.notes };
    let partId = id;
    if (before) await tx.workerAssetPart.update({ where: { id: before.id }, data });
    else {
      const last = await tx.workerAssetPart.aggregate({ where: { assetId }, _max: { sort: true } });
      partId = (await tx.workerAssetPart.create({ data: { ...data, assetId, sort: (last._max.sort ?? 0) + 1 } })).id;
      if (!asset.partsEnabled) await tx.workerAsset.update({ where: { id: assetId }, data: { partsEnabled: true } });
    }
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetPart", entityId: partId!, action: before ? "updated" : "added", diff: { tool: asset.number, name: input.name } });
  });
  return partsFor(ctx, assetId);
}

/** Takes a part off, with its photo and documents. */
export async function removePart(ctx: RequestContext, assetId: string, id: string) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const before = await tx.workerAssetPart.findFirst({ where: { id, assetId, deletedAt: null }, include: { documents: { where: { deletedAt: null } } } });
    if (!before) throw notFound("That part isn't there any more");
    if (before.photoFileId) await purgeStoredFile(tx, before.photoFileId);
    for (const document of before.documents) if (document.fileId) await purgeStoredFile(tx, document.fileId);
    await tx.workerAssetDocument.updateMany({ where: { partId: id, deletedAt: null }, data: { deletedAt: new Date(), fileId: null } });
    await tx.workerAssetPart.update({ where: { id }, data: { deletedAt: new Date(), photoFileId: null } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetPart", entityId: id, action: "removed", diff: { tool: asset.number, name: before.name } });
  });
  return partsFor(ctx, assetId);
}

// ─── Works with ─────────────────────────────────────────────────────────

export interface LinkedView {
  id: string;
  number: number;
  name: string;
  categoryIcon: string;
  photoFileId: string | null;
  makeModel: string | null;
}

/** The tools it's used with (both sides of each pair), and the rest of yours to pick from. */
export async function worksWithFor(ctx: RequestContext, assetId: string): Promise<{ linked: LinkedView[]; others: LinkedView[] }> {
  await ownAsset(db, ctx, assetId);
  const links = await db.workerAssetLink.findMany({ where: { OR: [{ aId: assetId }, { bId: assetId }] } });
  const linkedIds = new Set(links.map((link) => (link.aId === assetId ? link.bId : link.aId)));
  const rows = await db.workerAsset.findMany({ where: { ownerUserId: ctx.userId, deletedAt: null, id: { not: assetId } }, orderBy: { number: "asc" } });
  const toView = (row: (typeof rows)[number]): LinkedView => ({
    id: row.id,
    number: row.number,
    name: row.name,
    categoryIcon: categoryOf(row.category).icon,
    photoFileId: row.photoFileId,
    makeModel: [row.make, row.model].filter(Boolean).join(" ") || null,
  });
  return {
    linked: rows.filter((row) => linkedIds.has(row.id)).map(toView),
    others: rows.filter((row) => !linkedIds.has(row.id) && !row.archivedAt).map(toView),
  };
}

const pairOf = (first: string, second: string) => (first < second ? { aId: first, bId: second } : { aId: second, bId: first });

export async function linkWorksWith(ctx: RequestContext, assetId: string, otherId: string) {
  if (assetId === otherId) throw badRequest("Pick another tool");
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const other = await ownAsset(tx, ctx, otherId);
    const pair = pairOf(assetId, otherId);
    await tx.workerAssetLink.upsert({ where: { aId_bId: pair }, create: pair, update: {} });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: assetId, action: "works with", diff: { tool: asset.number, with: other.number } });
  });
  return worksWithFor(ctx, assetId);
}

export async function unlinkWorksWith(ctx: RequestContext, assetId: string, otherId: string) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    await tx.workerAssetLink.deleteMany({ where: pairOf(assetId, otherId) });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: assetId, action: "no longer works with", diff: { tool: asset.number, other: otherId } });
  });
  return worksWithFor(ctx, assetId);
}

// ─── Lent to ────────────────────────────────────────────────────────────

export interface LoanView {
  id: string;
  person: string;
  lentOn: string;
  dueBack: string | null;
  returnedOn: string | null;
  notes: string | null;
}

export async function loansFor(ctx: RequestContext, assetId: string): Promise<LoanView[]> {
  await ownAsset(db, ctx, assetId);
  const rows = await db.workerAssetLoan.findMany({ where: { assetId }, orderBy: [{ lentOn: "desc" }, { createdAt: "desc" }], take: 50 });
  return rows.map((row) => ({ id: row.id, person: row.person, lentOn: dayOf(row.lentOn)!, dueBack: dayOf(row.dueBack), returnedOn: dayOf(row.returnedOn), notes: row.notes }));
}

/** Lent to a mate. Lending it while it's already out gives it back from the last person first. */
export async function lend(ctx: RequestContext, assetId: string, input: LendInput) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    await tx.workerAssetLoan.updateMany({ where: { assetId, returnedOn: null }, data: { returnedOn: asDate(input.lentOn) } });
    await tx.workerAssetLoan.create({ data: { assetId, person: input.person, lentOn: asDate(input.lentOn)!, dueBack: asDate(input.dueBack), notes: input.notes } });
    await tx.workerAsset.update({ where: { id: assetId }, data: { lentTo: input.person, lentOn: asDate(input.lentOn), lentDueBack: asDate(input.dueBack) } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: assetId, action: "lent", diff: { tool: asset.number, to: input.person, dueBack: input.dueBack } });
  });
  return getAsset(ctx, assetId);
}

export async function giveBack(ctx: RequestContext, assetId: string, returnedOn: string) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    if (!asset.lentTo) throw badRequest("It isn't lent out");
    await tx.workerAssetLoan.updateMany({ where: { assetId, returnedOn: null }, data: { returnedOn: asDate(returnedOn) } });
    await tx.workerAsset.update({ where: { id: assetId }, data: { lentTo: null, lentOn: null, lentDueBack: null } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: ENTITY_TYPE, entityId: assetId, action: "given back", diff: { tool: asset.number, from: asset.lentTo } });
  });
  return getAsset(ctx, assetId);
}

// ─── Manuals, links and documents ───────────────────────────────────────

export interface DocumentView {
  id: string;
  kind: string;
  title: string;
  fileId: string | null;
  url: string | null;
  /** "application/pdf", "image/jpeg"; null for a link. */
  mime: string | null;
  partId: string | null;
  /** Filed to a copy and shared with this one. */
  fromCopy: boolean;
  /** Shared with this tool's copies. */
  shared: boolean;
  addedAt: Date;
}

/** Its own documents, and the manuals, warranties and links filed to its copies. */
export async function documentsFor(ctx: RequestContext, assetId: string): Promise<{ documents: DocumentView[]; copies: number }> {
  const asset = await ownAsset(db, ctx, assetId);
  const copies = asset.docSetId ? await db.workerAsset.findMany({ where: { ownerUserId: ctx.userId, docSetId: asset.docSetId, deletedAt: null, id: { not: assetId } }, select: { id: true } }) : [];
  const rows = await db.workerAssetDocument.findMany({
    where: {
      deletedAt: null,
      OR: [{ assetId }, ...(copies.length ? [{ assetId: { in: copies.map((copy) => copy.id) }, partId: null, kind: { in: [...SHARED_KINDS] } }] : [])],
    },
    orderBy: [{ sort: "asc" }, { createdAt: "asc" }],
  });
  const files = await db.storedFile.findMany({ where: { id: { in: rows.flatMap((row) => (row.fileId ? [row.fileId] : [])) } }, select: { id: true, mime: true } });
  const mimeOf = new Map(files.map((file) => [file.id, file.mime]));
  return {
    copies: copies.length,
    documents: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      fileId: row.fileId,
      url: row.url,
      mime: row.fileId ? (mimeOf.get(row.fileId) ?? null) : null,
      partId: row.partId,
      fromCopy: row.assetId !== assetId,
      shared: copies.length > 0 && !row.partId && isShared(row.kind),
      addedAt: row.createdAt,
    })),
  };
}

export async function addDocument(ctx: RequestContext, assetId: string, input: DocumentInput) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    if (input.partId && !(await tx.workerAssetPart.findFirst({ where: { id: input.partId, assetId, deletedAt: null }, select: { id: true } }))) throw badRequest("That part isn't there any more");
    if (input.fileId) await attachToBlock(tx, ctx, input.fileId);
    const last = await tx.workerAssetDocument.aggregate({ where: { assetId }, _max: { sort: true } });
    const row = await tx.workerAssetDocument.create({
      data: { assetId, partId: input.partId, kind: input.url && !input.fileId ? "LINK" : input.kind, title: input.title, fileId: input.fileId, url: input.fileId ? null : input.url, sort: (last._max.sort ?? 0) + 1 },
    });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetDocument", entityId: row.id, action: "added", diff: { tool: asset.number, title: input.title, kind: row.kind } });
  });
  return documentsFor(ctx, assetId);
}

/** The document's own, or one shared from a copy of the same model. */
async function documentOn(tx: Tx, asset: { id: string; docSetId: string | null }, id: string) {
  const document = await tx.workerAssetDocument.findFirst({ where: { id, deletedAt: null }, include: { asset: { select: { docSetId: true, ownerUserId: true } } } });
  if (!document || (document.assetId !== asset.id && (!asset.docSetId || document.asset.docSetId !== asset.docSetId))) throw notFound("That document isn't there any more");
  return document;
}

export async function renameDocument(ctx: RequestContext, assetId: string, id: string, input: { title: string; kind: DocumentInput["kind"] }) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const before = await documentOn(tx, asset, id);
    await tx.workerAssetDocument.update({ where: { id }, data: { title: input.title, kind: before.url ? "LINK" : input.kind } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetDocument", entityId: id, action: "updated", diff: { title: input.title, before: before.title } });
  });
  return documentsFor(ctx, assetId);
}

/** Removes a document (from every copy, if it's shared); its file goes. */
export async function removeDocument(ctx: RequestContext, assetId: string, id: string) {
  await db.$transaction(async (tx) => {
    const asset = await ownAsset(tx, ctx, assetId);
    const before = await documentOn(tx, asset, id);
    if (before.fileId) await purgeStoredFile(tx, before.fileId);
    await tx.workerAssetDocument.update({ where: { id }, data: { deletedAt: new Date(), fileId: null } });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetDocument", entityId: id, action: "removed", diff: { tool: asset.number, title: before.title } });
  });
  return documentsFor(ctx, assetId);
}

// ─── Files, the tag page and settings ───────────────────────────────────

/** /api/files asks this: a photo or document is only ever shown to the person whose tool it's on. */
export async function canReadMyFile(ctx: RequestContext, fileId: string): Promise<boolean> {
  const mine = { ownerUserId: ctx.userId, deletedAt: null };
  const [asset, part, document] = await Promise.all([
    db.workerAsset.findFirst({ where: { ...mine, photoFileId: fileId }, select: { id: true } }),
    db.workerAssetPart.findFirst({ where: { photoFileId: fileId, deletedAt: null, asset: mine }, select: { id: true } }),
    db.workerAssetDocument.findFirst({ where: { fileId, deletedAt: null, asset: mine }, select: { id: true } }),
  ]);
  return !!(asset || part || document);
}

export interface TagSettingsView {
  showName: boolean;
  contactPhone: string | null;
  message: string | null;
  stickerLayout: string;
}

export async function tagSettings(ctx: RequestContext): Promise<TagSettingsView> {
  const row = await db.workerAssetSettings.findUnique({ where: { userId: ctx.userId } });
  return { showName: row?.showName ?? true, contactPhone: row?.contactPhone ?? null, message: row?.message ?? null, stickerLayout: row?.stickerLayout ?? "a4-21" };
}

export async function saveTagSettings(ctx: RequestContext, input: SettingsInput) {
  await db.$transaction(async (tx) => {
    await tx.workerAssetSettings.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, ...input }, update: input });
    await audit(tx, { blockId: BLOCK_ID, actorId: ctx.userId, entityType: "WorkerAssetSettings", entityId: ctx.userId, action: "updated", diff: { showName: input.showName, contactPhone: !!input.contactPhone, message: !!input.message } });
  });
  return tagSettings(ctx);
}

/** What someone who isn't the owner sees after scanning a tag: "This belongs to…". Null for an unknown or replaced code. */
export interface PublicTagView {
  name: string;
  number: number;
  ownerName: string | null;
  contactPhone: string | null;
  message: string | null;
}

export async function publicTag(code: string): Promise<PublicTagView | null> {
  const routeCode = await findRouteCode(db, code);
  if (!routeCode || routeCode.entityType !== ENTITY_TYPE) return null;
  const asset = await db.workerAsset.findFirst({ where: { id: routeCode.entityId, deletedAt: null } });
  if (!asset) return null;
  const [settings, owner] = await Promise.all([db.workerAssetSettings.findUnique({ where: { userId: asset.ownerUserId } }), db.user.findUnique({ where: { id: asset.ownerUserId }, select: { name: true } })]);
  const showName = settings?.showName ?? true;
  return { name: asset.name, number: asset.number, ownerName: showName ? (owner?.name ?? null) : null, contactPhone: settings?.contactPhone ?? null, message: settings?.message ?? null };
}

/** A tool's current tag code, whoever owns it: a scan by someone else is sent to the public page with it. */
export async function tagCodeOf(id: string): Promise<string | null> {
  const row = await db.workerAsset.findFirst({ where: { id, deletedAt: null }, select: { tagCode: true } });
  return row?.tagCode ?? null;
}

/** The storage clean-up: deleted tools' records go for good (their files already went). */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const rows = await db.workerAsset.findMany({ where: { deletedAt: { lt: options.before } }, take: 2000 });
  const items: CleanupItem[] = [];
  for (const row of rows) {
    const files = await db.storedFile.findMany({ where: { blockId: BLOCK_ID, purgedAt: null, id: { in: row.photoFileId ? [row.photoFileId] : [] } } });
    items.push({ companyId: null, kind: "deleted-tool", label: row.name, refId: row.id, bytes: files.reduce((total, file) => total + storedBytes(file), 0) });
    if (options.dryRun) continue;
    await db.$transaction(async (tx) => {
      for (const file of files) await purgeStoredFile(tx, file.id);
      await tx.workerAsset.delete({ where: { id: row.id } });
    });
  }
  return items;
}
