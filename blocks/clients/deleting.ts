// Deleting a client or a client's business, putting it back, and removing it
// for good (docs/recently-deleted.md).
//
//   Delete    `clients.delete`, Owners only by default, and only when nothing
//             uses it: no jobs, quotes or invoices for a client (Recently
//             deleted ones don't count), nobody left at a business. Every
//             Block answers through its `inUse` hook. It goes to Recently
//             deleted: off the Clients list and every picker, its page
//             only for Owners.
//   Put back  an Owner, from Settings › Recently deleted. A person comes
//             back only once their business is back.
//   For good  the nightly clean-up, once Recently deleted runs out and
//             nothing (even in Recently deleted) points at it any more.
//             "Referred by" on other clients just loses the name.

import "server-only";
import { conflict, freeToRemove, notFound, refuseWhileUsed, requireCompany, requirePutBack, type CleanupItem, type DeletedItem, type InUseQuery, type LevelUsage, type RequestContext } from "@grid/core";
import { audit, db, namesById, removePicture } from "@grid/db";

const MOD = "clients";

export async function deleteClient(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const client = await db.client.findFirst({ where: { id, companyId, deletedAt: null }, select: { name: true } });
  if (!client) throw notFound("Client not found");
  await refuseWhileUsed({ companyId, entityType: "Client", entityId: id }, client.name);
  await db.$transaction(async (tx) => {
    const result = await tx.client.updateMany({ where: { id, companyId, deletedAt: null }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
    if (!result.count) throw notFound("Client not found");
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Client", entityId: id, action: "deleted", diff: { name: client.name } });
  });
  return { id, deleted: true };
}

/** Only once nobody's left at it: move or delete its people first. */
export async function deleteBusiness(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const business = await db.clientBusiness.findFirst({ where: { id, companyId, deletedAt: null }, select: { name: true } });
  if (!business) throw notFound("Business not found");
  await refuseWhileUsed({ companyId, entityType: "ClientBusiness", entityId: id }, business.name, { after: "Move or delete them first." });
  await db.$transaction(async (tx) => {
    await tx.clientBusiness.update({ where: { id }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ClientBusiness", entityId: id, action: "deleted", diff: { name: business.name } });
  });
  return { id, deleted: true };
}

export async function restoreClient(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const client = await tx.client.findFirst({ where: { id, companyId, deletedAt: { not: null } }, select: { name: true, businessId: true } });
    if (!client) throw notFound("That client isn't in Recently deleted any more");
    if (client.businessId && (await tx.clientBusiness.findFirst({ where: { id: client.businessId, deletedAt: { not: null } }, select: { id: true } }))) {
      throw conflict(`${client.name}'s business is deleted too. Put the business back first.`);
    }
    await tx.client.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "Client", entityId: id, action: "restored_from_deleted", diff: { name: client.name } });
  });
  return { id, deletedAt: null };
}

export async function restoreBusiness(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const business = await tx.clientBusiness.findFirst({ where: { id, companyId, deletedAt: { not: null } }, select: { name: true } });
    if (!business) throw notFound("That business isn't in Recently deleted any more");
    await tx.clientBusiness.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ClientBusiness", entityId: id, action: "restored_from_deleted", diff: { name: business.name } });
  });
  return { id, deletedAt: null };
}

/** Settings › Recently deleted: this business's deleted clients and client businesses. */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("clients.delete")) return [];
  const companyId = ctx.companyId;
  const [clients, businesses] = await Promise.all([
    db.client.findMany({ where: { companyId, deletedAt: { not: null } }, select: { id: true, name: true, contactName: true, business: { select: { name: true } }, deletedAt: true, deletedById: true }, orderBy: { deletedAt: "desc" }, take: 500 }),
    db.clientBusiness.findMany({ where: { companyId, deletedAt: { not: null } }, select: { id: true, name: true, deletedAt: true, deletedById: true }, orderBy: { deletedAt: "desc" }, take: 500 }),
  ]);
  const names = await namesById([...clients, ...businesses].map((row) => row.deletedById));
  return [
    ...clients.map((client) => ({
      group: "Clients",
      id: client.id,
      title: client.name,
      detail: [client.contactName, client.business?.name].filter(Boolean).join(" · ") || null,
      deletedAt: client.deletedAt!,
      deletedBy: names.get(client.deletedById ?? "") ?? null,
      restorePath: `/clients/${client.id}/restore`,
    })),
    ...businesses.map((business) => ({
      group: "Client businesses",
      id: business.id,
      title: business.name,
      detail: null,
      deletedAt: business.deletedAt!,
      deletedBy: names.get(business.deletedById ?? "") ?? null,
      restorePath: `/clients/businesses/${business.id}/restore`,
    })),
  ];
}

/** People at a client business: it isn't deleted while anyone's at it. */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  if (query.entityType !== "ClientBusiness") return [];
  const count = await db.client.count({ where: { businessId: query.entityId, companyId: query.companyId, ...(query.includeDeleted ? {} : { deletedAt: null }) } });
  return [{ count, one: "person", many: "people" }];
}

/** The nightly clean-up: deleted clients and client businesses, once nothing points at them. */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const items: CleanupItem[] = [];
  const clients = await db.client.findMany({ where: { deletedAt: { lt: options.before } }, select: { id: true, companyId: true, name: true, photoKey: true }, take: 500 });
  for (const client of clients) {
    if (!(await freeToRemove({ companyId: client.companyId, entityType: "Client", entityId: client.id }))) continue;
    items.push({ companyId: client.companyId, kind: "deleted-client", label: `Client ${client.name}`, refId: client.id, bytes: 0 });
    if (options.dryRun) continue;
    await db.$transaction(async (tx) => {
      await tx.client.updateMany({ where: { referredByClientId: client.id }, data: { referredByClientId: null } });
      await tx.client.delete({ where: { id: client.id } });
      await audit(tx, { blockId: MOD, actorId: null, companyId: client.companyId, entityType: "Client", entityId: client.id, action: "removed_for_good", diff: { name: client.name } });
    });
    if (client.photoKey) await removePicture(client.photoKey).catch(() => {});
  }
  const businesses = await db.clientBusiness.findMany({ where: { deletedAt: { lt: options.before } }, select: { id: true, companyId: true, name: true, logoKey: true }, take: 500 });
  for (const business of businesses) {
    if (!(await freeToRemove({ companyId: business.companyId, entityType: "ClientBusiness", entityId: business.id }))) continue;
    items.push({ companyId: business.companyId, kind: "deleted-client", label: `Client business ${business.name}`, refId: business.id, bytes: 0 });
    if (options.dryRun) continue;
    await db.$transaction(async (tx) => {
      await tx.clientBusiness.delete({ where: { id: business.id } });
      await audit(tx, { blockId: MOD, actorId: null, companyId: business.companyId, entityType: "ClientBusiness", entityId: business.id, action: "removed_for_good", diff: { name: business.name } });
    });
    if (business.logoKey) await removePicture(business.logoKey).catch(() => {});
  }
  return items;
}
