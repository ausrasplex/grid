// Deleting an invoice, putting it back, and removing it for good
// (docs/recently-deleted.md, docs/invoices-block.md "Deleting an invoice").
//
// Approved invoices are tax records (kept 5 years, numbered in order), so
// only two kinds can be deleted:
//   - a draft: whoever can make drafts (invoices.create)
//   - a voided invoice: `invoices.delete`, Owners only by default. Its
//     number stays used: the next invoice never gets it.
// An approved, sent or paid invoice is Voided first (Void, already built),
// never deleted straight out.
//
// Deleted invoices go to Recently deleted: hidden from every list. An Owner
// puts one back from Settings › Recently deleted while its job, client and
// quotes are still there. The nightly clean-up removes it for good once
// Recently deleted runs out. A copy already in Xero isn't touched.

import "server-only";
import { conflict, forbidden, notFound, requireCompany, requirePutBack, type CleanupItem, type DeletedItem, type InUseQuery, type LevelUsage, type RequestContext } from "@grid/core";
import { audit, db, namesById, purgeStoredFile, storedBytes } from "@grid/db";
import { dropCache } from "./pdf";

const MOD = "invoices";

export async function deleteInvoice(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id, companyId, deletedAt: null } });
    if (!invoice) throw notFound("Invoice not found");
    if (invoice.status === "DRAFT") {
      if (!ctx.permissions.has("invoices.create")) throw forbidden("You can't delete draft invoices.");
    } else if (invoice.status === "VOID") {
      if (!ctx.permissions.has("invoices.delete")) throw forbidden("Only an Owner can delete a voided invoice.");
    } else {
      throw conflict("An approved invoice is a tax record, so it can't be deleted. Void it first.");
    }
    await tx.invoice.update({ where: { id }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: id, action: "deleted", diff: { number: invoice.number, title: invoice.title, status: invoice.status } });
  });
  return { id, deleted: true };
}

export async function restoreInvoice(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id, companyId, deletedAt: { not: null } } });
    if (!invoice) throw notFound("That invoice isn't in Recently deleted any more");
    const name = invoice.number ?? `The draft "${invoice.title}"`;
    if (invoice.clientId && !(await tx.client.findFirst({ where: { id: invoice.clientId, deletedAt: null }, select: { id: true } }))) {
      throw conflict(`${name}'s client is deleted too. Put the client back first.`);
    }
    if (invoice.projectId && (await tx.project.findFirst({ where: { id: invoice.projectId, deletedAt: { not: null } }, select: { id: true } }))) {
      throw conflict(`${name}'s job is deleted too. Put the job back first.`);
    }
    const deletedQuotes = invoice.quoteIds.length ? await tx.quote.findMany({ where: { id: { in: invoice.quoteIds }, deletedAt: { not: null } }, select: { number: true } }) : [];
    if (deletedQuotes.length) throw conflict(`${name} was made from ${deletedQuotes.map((quote) => quote.number).join(", ")}, which ${deletedQuotes.length === 1 ? "is" : "are"} deleted too. Put ${deletedQuotes.length === 1 ? "it" : "them"} back first.`);
    await tx.invoice.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: id, action: "restored_from_deleted", diff: { number: invoice.number, title: invoice.title } });
  });
  return { id, deletedAt: null };
}

/** Settings › Recently deleted: this business's deleted invoices (drafts and voided). */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("invoices.delete")) return [];
  const rows = await db.invoice.findMany({
    where: { companyId: ctx.companyId, deletedAt: { not: null } },
    select: { id: true, number: true, title: true, status: true, clientId: true, deletedAt: true, deletedById: true },
    orderBy: { deletedAt: "desc" },
    take: 500,
  });
  const [names, clients] = await Promise.all([
    namesById(rows.map((row) => row.deletedById)),
    db.client.findMany({ where: { id: { in: rows.flatMap((row) => (row.clientId ? [row.clientId] : [])) } }, select: { id: true, name: true } }),
  ]);
  const clientNames = new Map(clients.map((client) => [client.id, client.name]));
  return rows.map((row) => ({
    group: "Invoices",
    id: row.id,
    title: [row.number, row.title].filter(Boolean).join(" "),
    detail: [row.status === "VOID" ? "Voided" : "Draft", clientNames.get(row.clientId ?? "")].filter(Boolean).join(" · "),
    deletedAt: row.deletedAt!,
    deletedBy: names.get(row.deletedById ?? "") ?? null,
    restorePath: `/invoices/${row.id}/restore`,
  }));
}

/**
 * Invoices for a job, client or quote: none of those is deleted while one (not
 * deleted) points at it. A voided invoice doesn't hold up voiding or deleting
 * its quote; the clean-up still waits for every invoice that names it.
 */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  const deleted = query.includeDeleted ? {} : { deletedAt: null, ...(query.entityType === "Quote" ? { status: { not: "VOID" as const } } : {}) };
  const where =
    query.entityType === "Project" ? { projectId: query.entityId } : query.entityType === "Client" ? { clientId: query.entityId } : query.entityType === "Quote" ? { quoteIds: { has: query.entityId } } : null;
  if (!where) return [];
  return [{ count: await db.invoice.count({ where: { companyId: query.companyId, ...where, ...deleted } }), one: "invoice", many: "invoices" }];
}

/** The nightly clean-up: deleted invoices, once Recently deleted has run out. */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const invoices = await db.invoice.findMany({ where: { deletedAt: { lt: options.before } }, select: { id: true, companyId: true, number: true, title: true, pdfFileId: true }, take: 500 });
  const items: CleanupItem[] = [];
  for (const invoice of invoices) {
    const files = invoice.pdfFileId ? await db.storedFile.findMany({ where: { id: invoice.pdfFileId, purgedAt: null } }) : [];
    items.push({ companyId: invoice.companyId, kind: "deleted-invoice", label: `Invoice ${[invoice.number, invoice.title].filter(Boolean).join(" ")}`, refId: invoice.id, bytes: files.reduce((total, file) => total + storedBytes(file), 0) });
    if (options.dryRun) continue;
    await dropCache([invoice.id]);
    await db.$transaction(async (tx) => {
      for (const file of files) await purgeStoredFile(tx, file.id);
      // A redo made from it keeps going, just without the link back.
      await tx.invoice.updateMany({ where: { redoOfId: invoice.id }, data: { redoOfId: null } });
      // Lines, payments and events go with it (cascade). The activity log keeps its entries.
      await tx.invoice.delete({ where: { id: invoice.id } });
      await audit(tx, { blockId: MOD, actorId: null, companyId: invoice.companyId, entityType: "Invoice", entityId: invoice.id, action: "removed_for_good", diff: { number: invoice.number, title: invoice.title } });
    });
  }
  return items;
}
