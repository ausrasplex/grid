// Deleting a site, putting it back, and removing it for good
// (docs/recently-deleted.md).
//
//   Delete    `sites.delete`, Owners only by default, by the business that
//             looks after the site, and only when nothing uses it: no jobs
//             (any business's), no quotes, no gear left there, and no other
//             business with it on their Sites list. Every Block answers
//             through its `inUse` hook. It goes to Recently deleted: off the
//             Sites list, its page and /go link only for Owners.
//   Put back  an Owner, from Settings › Recently deleted, unless a new site
//             was made at the same address since.
//   For good  the nightly clean-up, once Recently deleted runs out and nothing
//             (even in Recently deleted) points at it: its buildings, levels,
//             site notes and QR code go with it.

import "server-only";
import { conflict, forbidden, freeToRemove, notFound, refuseWhileUsed, requireCompany, requirePutBack, type CleanupItem, type DeletedItem, type InUseQuery, type LevelUsage, type RequestContext } from "@grid/core";
import { audit, db, namesById } from "@grid/db";

const MOD = "sites";

export async function deleteSite(ctx: RequestContext, siteId: string) {
  const companyId = requireCompany(ctx);
  const site = await db.site.findFirst({ where: { id: siteId, deletedAt: null, OR: [{ ownerCompanyId: companyId }, { states: { some: { companyId } } }] }, select: { name: true, ownerCompanyId: true } });
  if (!site) throw notFound("Site not found");
  if (site.ownerCompanyId !== companyId) throw forbidden("Only the business that looks after this site can delete it.");
  await refuseWhileUsed({ companyId, entityType: "Site", entityId: siteId }, site.name);
  await db.$transaction(async (tx) => {
    await tx.site.update({ where: { id: siteId }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Site", entityId: siteId, action: "deleted", diff: { name: site.name } });
  });
  return { id: siteId, deleted: true };
}

export async function restoreSite(ctx: RequestContext, siteId: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const site = await tx.site.findFirst({ where: { id: siteId, ownerCompanyId: companyId, deletedAt: { not: null } }, select: { name: true, addressKey: true } });
    if (!site) throw notFound("That site isn't in Recently deleted any more");
    const twin = await tx.site.findFirst({ where: { ownerCompanyId: companyId, addressKey: site.addressKey, deletedAt: null }, select: { name: true } });
    if (twin) throw conflict(`There's a new site at this address since, ${twin.name}. Use that one instead.`);
    await tx.site.update({ where: { id: siteId }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Site", entityId: siteId, action: "restored_from_deleted", diff: { name: site.name } });
  });
  return { id: siteId, deletedAt: null };
}

/** Settings › Recently deleted: sites this business looks after that were deleted. */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("sites.delete")) return [];
  const rows = await db.site.findMany({
    where: { ownerCompanyId: ctx.companyId, deletedAt: { not: null } },
    select: { id: true, name: true, address: true, deletedAt: true, deletedById: true },
    orderBy: { deletedAt: "desc" },
    take: 500,
  });
  const names = await namesById(rows.map((row) => row.deletedById));
  return rows.map((row) => ({
    group: "Sites",
    id: row.id,
    title: row.name,
    detail: row.address === row.name ? null : row.address,
    deletedAt: row.deletedAt!,
    deletedBy: names.get(row.deletedById ?? "") ?? null,
    restorePath: `/sites/${row.id}/restore`,
  }));
}

/** Other businesses with the site on their Sites list (a shared site): it isn't deleted from under them. */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "Site") return [];
  const count = await db.siteCompanyState.count({ where: { siteId: query.entityId, companyId: { not: query.companyId } } });
  return [{ count, one: "other business using it", many: "other businesses using it" }];
}

/** The nightly clean-up: deleted sites, once nothing points at them. */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const sites = await db.site.findMany({ where: { deletedAt: { lt: options.before } }, select: { id: true, name: true, ownerCompanyId: true }, take: 500 });
  const items: CleanupItem[] = [];
  for (const site of sites) {
    if (!(await freeToRemove({ companyId: site.ownerCompanyId, entityType: "Site", entityId: site.id }))) continue;
    items.push({ companyId: site.ownerCompanyId, kind: "deleted-site", label: `Site ${site.name}`, refId: site.id, bytes: 0 });
    if (options.dryRun) continue;
    await db.$transaction(async (tx) => {
      await tx.userSiteLocation.deleteMany({ where: { siteId: site.id } });
      await tx.siteNote.deleteMany({ where: { siteId: site.id } });
      await tx.siteCompanyState.deleteMany({ where: { siteId: site.id } });
      await tx.level.deleteMany({ where: { building: { siteId: site.id } } });
      await tx.building.deleteMany({ where: { siteId: site.id } });
      await tx.routeCode.deleteMany({ where: { entityType: "Site", entityId: site.id } });
      await tx.site.delete({ where: { id: site.id } });
      await audit(tx, { blockId: MOD, actorId: null, companyId: site.ownerCompanyId, entityType: "Site", entityId: site.id, action: "removed_for_good", diff: { name: site.name } });
    });
  }
  return items;
}
