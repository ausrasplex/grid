// Deleting an asset, putting it back, and removing it for good
// (docs/recently-deleted.md, docs/assets-block.md "Deleting an asset").
//
//   Delete    `assets.delete`, Owners only by default. It goes to Recently
//             deleted with everything on it (photos, kit pieces, manuals,
//             history): off every list, scans and its QR tag no longer find
//             it, its page only for Owners.
//   Put back  an Owner, from Settings › Recently deleted. If another asset
//             took its barcode since, it comes back without one.
//   For good  the nightly clean-up, once Recently deleted runs out: its
//             photos, fault photos, kit pieces and manuals (shared manuals
//             move to one of its copies), and its history. The QR tag stays
//             revoked, so an old sticker still says it no longer works, and
//             its number is never given out again.

import "server-only";
import { notFound, requireCompany, requirePutBack, type CleanupItem, type DeletedItem, type InUseQuery, type LevelUsage, type RequestContext } from "@grid/core";
import { audit, db, namesById, purgeStoredFile, raiseNumberFloor, storedBytes } from "@grid/db";
import { removeKitAndDocuments } from "./kit";

const MOD = "assets";

export async function deleteAsset(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const asset = await tx.asset.findFirst({ where: { id, companyId, deletedAt: null }, select: { number: true, name: true } });
    if (!asset) throw notFound("Asset not found");
    await tx.asset.update({ where: { id }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Asset", entityId: id, action: "deleted", diff: { number: asset.number, name: asset.name } });
  });
  return { id, deleted: true };
}

export async function restoreAsset(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  const result = await db.$transaction(async (tx) => {
    const asset = await tx.asset.findFirst({ where: { id, companyId, deletedAt: { not: null } }, select: { number: true, name: true, barcode: true } });
    if (!asset) throw notFound("That asset isn't in Recently deleted any more");
    // Its barcode went to another asset while it was away: it comes back without one.
    const barcodeTaken = !!asset.barcode && !!(await tx.asset.findFirst({ where: { companyId, deletedAt: null, barcode: { equals: asset.barcode, mode: "insensitive" } }, select: { id: true } }));
    await tx.asset.update({ where: { id }, data: { deletedAt: null, deletedById: null, ...(barcodeTaken ? { barcode: null } : {}) } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Asset", entityId: id, action: "restored_from_deleted", diff: { number: asset.number, name: asset.name, barcodeDropped: barcodeTaken || undefined } });
    return { barcodeTaken };
  });
  return { id, deletedAt: null, ...result };
}

/**
 * Settings › Recently deleted: this business's deleted assets. Assets deleted
 * before Nov 2026's change already lost their photos and kit, so they're
 * left off (no "deleted by") and the clean-up removes what's left.
 */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("assets.delete")) return [];
  const rows = await db.asset.findMany({
    where: { companyId: ctx.companyId, deletedAt: { not: null }, deletedById: { not: null } },
    select: { id: true, number: true, name: true, make: true, model: true, deletedAt: true, deletedById: true },
    orderBy: { deletedAt: "desc" },
    take: 500,
  });
  const names = await namesById(rows.map((row) => row.deletedById));
  return rows.map((row) => ({
    group: "Assets",
    id: row.id,
    title: `No. ${row.number} ${row.name}`,
    detail: [row.make, row.model].filter(Boolean).join(" ") || null,
    deletedAt: row.deletedAt!,
    deletedBy: names.get(row.deletedById ?? "") ?? null,
    restorePath: `/assets/${row.id}/restore`,
  }));
}

/** Gear left at a site right now: the site isn't deleted from under it. */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Site") return [];
  const count = await db.assetCustody.count({ where: { siteId: query.entityId, toAt: null, asset: { companyId: query.companyId, deletedAt: null } } });
  return [{ count, one: "asset left there", many: "assets left there" }];
}

/** The nightly clean-up: deleted assets, once Recently deleted has run out. */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const assets = await db.asset.findMany({
    where: { deletedAt: { lt: options.before } },
    select: { id: true, companyId: true, number: true, name: true, docSetId: true, photoFileIds: true, faults: { select: { photoFileIds: true, events: { select: { photoFileIds: true } } } } },
    take: 500,
  });
  const items: CleanupItem[] = [];
  for (const asset of assets) {
    const fileIds = [...asset.photoFileIds, ...asset.faults.flatMap((fault) => [...fault.photoFileIds, ...fault.events.flatMap((event) => event.photoFileIds)])];
    const files = await db.storedFile.findMany({ where: { id: { in: fileIds }, purgedAt: null } });
    items.push({ companyId: asset.companyId, kind: "deleted-asset", label: `Asset No. ${asset.number} ${asset.name}`, refId: asset.id, bytes: files.reduce((total, file) => total + storedBytes(file), 0) });
    if (options.dryRun) continue;
    await db.$transaction(async (tx) => {
      await raiseNumberFloor(tx, asset.companyId, "asset", asset.number);
      // Kit pieces and manuals (shared manuals move to one of its copies), then its own photos.
      await removeKitAndDocuments(tx, asset);
      for (const file of files) await purgeStoredFile(tx, file.id);
      await tx.routeCode.updateMany({ where: { entityType: "Asset", entityId: asset.id, revokedAt: null }, data: { revokedAt: new Date() } });
      // Custody, faults, losses, checks, bookings, routines, kit pieces and manuals go with it (cascade).
      await tx.asset.delete({ where: { id: asset.id } });
      await audit(tx, { blockId: MOD, actorId: null, companyId: asset.companyId, entityType: "Asset", entityId: asset.id, action: "removed_for_good", diff: { number: asset.number, name: asset.name } });
    });
  }
  return items;
}
