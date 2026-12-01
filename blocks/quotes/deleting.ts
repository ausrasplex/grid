// Deleting a quote, putting it back, and removing it for good
// (docs/recently-deleted.md, docs/quotations-block.md "Deleting a quote").
//
//   Delete    a draft never sent: anyone who can write quotes (as before).
//             A draft, withdrawn, declined, expired or voided quote:
//             `quotes.delete`, Owners and Admins by default. A sent quote is
//             withdrawn first, an accepted one voided first (decided Dec
//             2026, like invoices). Not while an invoice (not deleted or
//             voided) was made from it. It goes to Recently deleted: hidden
//             from every list, its client's link (/q/…) stops working.
//   Quoting job  a quote's Quoting job (the take-off) goes with it, if it
//             has nothing else in it (plans, photos…). Otherwise the quote
//             can't be deleted: Decline it instead to keep the plans.
//   Put back  an Owner, from Settings › Recently deleted, while its client
//             and job are still there. Its Quoting job comes back with it.
//   For good  the nightly clean-up, once Recently deleted runs out and no
//             invoice (even a deleted one) points at it. Its number is
//             never given out again.

import "server-only";
import { rm } from "node:fs/promises";
import { conflict, forbidden, freeToRemove, notFound, refuseWhileUsed, requireCompany, requirePutBack, usageWords, whatUses, type CleanupItem, type DeletedItem, type InUseQuery, type LevelUsage, type RequestContext } from "@grid/core";
import { audit, cacheRoot, db, namesById, purgeStoredFile, raiseNumberFloor, storedBytes, trailingNumber } from "@grid/db";
import { deleteQuotingJob, restoreQuotingJob } from "@grid/block-projects";

const MOD = "quotes";
const QUOTING = ["QUOTING", "NOT_WON"];
/** Quotes that are finished with, so they can be deleted. Sent ones are withdrawn first, accepted ones voided. */
export const DELETABLE = ["DRAFT", "WITHDRAWN", "DECLINED", "EXPIRED", "VOID"];

export async function deleteQuote(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const quote = await db.quote.findFirst({ where: { id, companyId, deletedAt: null }, include: { _count: { select: { revisions: true } } } });
  if (!quote) throw notFound("Quote not found");
  const neverSentDraft = quote.status === "DRAFT" && !quote._count.revisions && !quote.sentAt;
  const owner = ctx.permissions.has("quotes.delete");
  if (quote.status === "SENT") throw conflict(`${quote.number} is waiting on the client. Withdraw it first, then delete it.`);
  if (quote.status === "ACCEPTED") throw conflict(`${quote.number} was accepted. Void it first, then delete it.`);
  if (!DELETABLE.includes(quote.status)) throw conflict(`${quote.number} can't be deleted.`);
  if (!owner && !(neverSentDraft && ctx.permissions.has("quotes.create"))) {
    throw forbidden(neverSentDraft ? "You can't delete quotes." : "Only an Owner or Admin can delete a quote that's been sent.");
  }
  await refuseWhileUsed({ companyId, entityType: "Quote", entityId: id }, quote.number, { after: "Delete or void those first." });

  // Its Quoting job goes too, but only if the take-off is all it holds.
  const job = quote.projectId ? await db.project.findFirst({ where: { id: quote.projectId, deletedAt: null }, select: { id: true, status: true } }) : null;
  const quotingJob = job && QUOTING.includes(job.status) ? job : null;
  if (quotingJob) {
    const inside = (await whatUses({ companyId, entityType: "Project", entityId: quotingJob.id, includeDeleted: false })).filter((line) => line.blockId !== MOD);
    if (inside.length) throw conflict(`${quote.number}'s Quoting job has ${usageWords(inside)}. Mark the quote Declined instead to keep them.`);
  }

  const removedAt = new Date();
  await db.$transaction(async (tx) => {
    await tx.quote.update({ where: { id }, data: { deletedAt: removedAt, deletedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: quote.projectId, entityType: "Quote", entityId: id, action: "deleted", diff: { number: quote.number, title: quote.title, status: quote.status } });
    if (quotingJob) await deleteQuotingJob(tx, ctx, quotingJob.id, removedAt);
  });
  // Where to go next: back to its job, unless the job went with it (a Quoting job).
  return { id, deleted: true, jobId: job && !quotingJob ? job.id : null };
}

export async function restoreQuote(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  requirePutBack(ctx);
  await db.$transaction(async (tx) => {
    const quote = await tx.quote.findFirst({ where: { id, companyId, deletedAt: { not: null } } });
    if (!quote) throw notFound("That quote isn't in Recently deleted any more");
    if (quote.clientId && !(await tx.client.findFirst({ where: { id: quote.clientId, deletedAt: null }, select: { id: true } }))) {
      throw conflict(`${quote.number}'s client is deleted too. Put the client back first.`);
    }
    if (quote.projectId) {
      const job = await tx.project.findFirst({ where: { id: quote.projectId }, select: { deletedAt: true } });
      // Its Quoting job went with it: they come back together. Any other deleted job must come back first.
      if (job?.deletedAt && job.deletedAt.getTime() !== quote.deletedAt!.getTime()) throw conflict(`${quote.number}'s job is deleted too. Put the job back first.`);
      if (job?.deletedAt) await restoreQuotingJob(tx, ctx, quote.projectId, job.deletedAt);
    }
    await tx.quote.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: quote.projectId, entityType: "Quote", entityId: id, action: "restored_from_deleted", diff: { number: quote.number, title: quote.title } });
  });
  return { id, deletedAt: null };
}

/** Settings › Recently deleted: this business's deleted quotes. */
export async function recentlyDeleted(ctx: RequestContext): Promise<DeletedItem[]> {
  if (!ctx.companyId || !ctx.permissions.has("quotes.delete")) return [];
  const rows = await db.quote.findMany({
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
  const statusWords: Record<string, string> = { DRAFT: "Draft", SENT: "Sent", ACCEPTED: "Accepted", DECLINED: "Declined", WITHDRAWN: "Withdrawn", EXPIRED: "Expired", VOID: "Voided" };
  return rows.map((row) => ({
    group: "Quotes",
    id: row.id,
    title: `${row.number} ${row.title}`,
    detail: [statusWords[row.status] ?? row.status, clientNames.get(row.clientId ?? "")].filter(Boolean).join(" · "),
    deletedAt: row.deletedAt!,
    deletedBy: names.get(row.deletedById ?? "") ?? null,
    restorePath: `/quotes/${row.id}/restore`,
  }));
}

/**
 * Quotes for a job, client or site (docs/recently-deleted.md): a job with a
 * quote isn't empty, and a client or site with quotes isn't deleted.
 * Variations (when they come) will answer for "Quote" here too.
 */
export async function inUse(query: InUseQuery): Promise<LevelUsage[]> {
  const field = query.entityType === "Project" ? "projectId" : query.entityType === "Client" ? "clientId" : query.entityType === "Site" ? "siteId" : null;
  if (!field) return [];
  const count = await db.quote.count({ where: { companyId: query.companyId, [field]: query.entityId, ...(query.includeDeleted ? {} : { deletedAt: null }) } });
  return [{ count, one: "quote", many: "quotes" }];
}

/** The nightly clean-up: deleted quotes, once Recently deleted has run out and nothing points at them. */
export async function purgeDeleted(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]> {
  const quotes = await db.quote.findMany({
    where: { deletedAt: { lt: options.before } },
    include: { revisions: { select: { id: true, pdfFileId: true } } },
    take: 500,
  });
  const items: CleanupItem[] = [];
  for (const quote of quotes) {
    if (!(await freeToRemove({ companyId: quote.companyId, entityType: "Quote", entityId: quote.id }))) continue;
    // Its PDFs, and the signing records' files (the signature and the sealed, signed PDF).
    const signing = await db.signRequest.findMany({ where: { blockId: MOD, refId: quote.id }, select: { signatureFileId: true, signedPdfFileId: true } });
    const fileIds = [
      ...quote.revisions.flatMap((revision) => (revision.pdfFileId ? [revision.pdfFileId] : [])),
      ...(quote.uploadedFileId ? [quote.uploadedFileId] : []),
      ...signing.flatMap((request) => [request.signatureFileId, request.signedPdfFileId].filter((fileId): fileId is string => !!fileId)),
    ];
    const files = await db.storedFile.findMany({ where: { id: { in: fileIds }, purgedAt: null } });
    items.push({ companyId: quote.companyId, kind: "deleted-quote", label: `Quote ${quote.number} ${quote.title}`, refId: quote.id, bytes: files.reduce((total, file) => total + storedBytes(file), 0) });
    if (options.dryRun) continue;
    await db.$transaction(async (tx) => {
      await raiseNumberFloor(tx, quote.companyId, "quote", trailingNumber(quote.number));
      for (const file of files) await purgeStoredFile(tx, file.id);
      await tx.signRequest.deleteMany({ where: { blockId: MOD, refId: quote.id } });
      // Lines, revisions and events go with the quote (cascade). The activity log keeps its entries.
      await tx.quote.delete({ where: { id: quote.id } });
      await audit(tx, { blockId: MOD, actorId: null, companyId: quote.companyId, entityType: "Quote", entityId: quote.id, action: "removed_for_good", diff: { number: quote.number, title: quote.title } });
    });
    await rm(cacheRoot("quotes", "pdf", quote.id), { recursive: true, force: true });
  }
  return items;
}

