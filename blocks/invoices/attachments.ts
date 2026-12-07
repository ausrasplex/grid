// Attachments (docs/invoices-block.md §3d): things on the job that go with
// an invoice. Each Block offers its own through the core `jobAttachables`
// hook; this file never imports those Blocks. A draft keeps what was ticked;
// Approve copies each file as it is then, into the invoice's own file, so
// changing or deleting the photo later never changes what the client gets.

import { app, badRequest, conflict, notFound, requireCompany, type JobAttachable, type RequestContext } from "@grid/core";
import { audit, db, pngOrWebpWithoutDetails, readStoredFile, saveGeneratedFile, saveImageUpload, MAX_UPLOAD_BYTES, type Tx } from "@grid/db";
import { attachmentFileName } from "./attachment-names";
import { removeJpegLocation } from "./photo-location";
import type { AttachmentsInput } from "./validation";

const MOD = "invoices";

/** The Blocks this business has on that offer things for invoices. */
function providers(ctx: RequestContext) {
  return app().registry.blocks.filter((block) => block.jobAttachables && (block.required || ctx.enabledBlocks.has(block.id)));
}

async function ownInvoice(companyId: string, invoiceId: string, tx: Tx = db) {
  const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, companyId, deletedAt: null }, select: { id: true, status: true, projectId: true, number: true } });
  if (!invoice) throw notFound("Invoice not found");
  return invoice;
}

export interface AttachableItem extends Omit<JobAttachable, "at"> {
  blockId: string;
  at: string;
}

/** Everything on the invoice's job that can be attached, grouped as each Block says, newest first. */
export async function attachableItems(ctx: RequestContext, invoiceId: string): Promise<AttachableItem[]> {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(companyId, invoiceId);
  if (!invoice.projectId) return [];
  const items: AttachableItem[] = [];
  for (const block of providers(ctx)) {
    try {
      const hook = await block.jobAttachables!();
      for (const item of await hook.list(ctx, invoice.projectId)) items.push({ ...item, blockId: block.id, at: item.at.toISOString() });
    } catch (error) {
      console.error(`[invoices] ${block.id} couldn't list what job ${invoice.projectId} has`, error);
    }
  }
  return items;
}

/** What's attached, in order, for the invoice page. */
export async function attachmentsFor(invoiceId: string) {
  const rows = await db.invoiceAttachment.findMany({ where: { invoiceId }, orderBy: { sort: "asc" } });
  return rows.map((row) => ({
    id: row.id,
    blockId: row.blockId,
    itemId: row.itemId,
    group: row.groupName,
    title: row.title,
    detail: row.detail,
    kind: row.kind,
    /** The invoice's own copy, once approved. */
    fileId: row.fileId,
    fileName: row.fileName,
    size: row.size,
    locationRemoved: row.locationRemoved,
    missing: row.missing,
  }));
}
export type AttachmentView = Awaited<ReturnType<typeof attachmentsFor>>[number];

/**
 * A draft's attachments, in this order (ticked, taken off or moved). Each
 * one has to be something the job offers this person now.
 */
export async function setAttachments(ctx: RequestContext, invoiceId: string, input: AttachmentsInput) {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(companyId, invoiceId);
  if (invoice.status !== "DRAFT") throw conflict("This invoice has been approved. Void it and redo it to change what goes with it.");
  if (!invoice.projectId && input.items.length) throw badRequest("This invoice isn't for a job, so there's nothing to attach");
  const before = await db.invoiceAttachment.findMany({ where: { invoiceId } });
  const kept = new Map(before.map((row) => [`${row.blockId}|${row.itemId}`, row]));
  const wanted = input.items.filter((item, index) => input.items.findIndex((other) => other.blockId === item.blockId && other.itemId === item.itemId) === index);
  // Only new ones need checking against what the job offers now.
  const fresh = wanted.filter((item) => !kept.has(`${item.blockId}|${item.itemId}`));
  const offered = fresh.length ? await attachableItems(ctx, invoiceId) : [];
  const offeredByKey = new Map(offered.map((item) => [`${item.blockId}|${item.itemId}`, item]));
  for (const item of fresh) if (!offeredByKey.has(`${item.blockId}|${item.itemId}`)) throw badRequest("One of those isn't on the job any more. Open Attach again.");

  await db.$transaction(async (tx) => {
    const current = await ownInvoice(companyId, invoiceId, tx);
    if (current.status !== "DRAFT") throw conflict("This invoice has been approved. Void it and redo it to change what goes with it.");
    const keys = new Set(wanted.map((item) => `${item.blockId}|${item.itemId}`));
    const gone = before.filter((row) => !keys.has(`${row.blockId}|${row.itemId}`));
    if (gone.length) await tx.invoiceAttachment.deleteMany({ where: { id: { in: gone.map((row) => row.id) } } });
    for (const [sort, item] of wanted.entries()) {
      const existing = kept.get(`${item.blockId}|${item.itemId}`);
      if (existing) {
        if (existing.sort !== sort) await tx.invoiceAttachment.update({ where: { id: existing.id }, data: { sort } });
        continue;
      }
      const offer = offeredByKey.get(`${item.blockId}|${item.itemId}`)!;
      await tx.invoiceAttachment.create({
        data: { invoiceId, companyId, blockId: item.blockId, itemId: item.itemId, groupName: offer.group, title: offer.title, detail: offer.detail, kind: offer.kind, sort, createdById: ctx.userId },
      });
    }
    const added = fresh.length;
    if (added || gone.length) {
      await audit(tx, {
        blockId: MOD,
        actorId: ctx.userId,
        companyId,
        projectId: invoice.projectId,
        entityType: "Invoice",
        entityId: invoiceId,
        action: "attachments_changed",
        diff: { added: fresh.map((item) => offeredByKey.get(`${item.blockId}|${item.itemId}`)!.title), removed: gone.map((row) => row.title), count: wanted.length },
      });
    }
  });
  return attachmentsFor(invoiceId);
}

/** The attachments a redo's new draft starts with: the same things, copied again at its Approve. */
export async function carryAttachments(tx: Tx, fromInvoiceId: string, toInvoiceId: string, userId: string) {
  const rows = await tx.invoiceAttachment.findMany({ where: { invoiceId: fromInvoiceId }, orderBy: { sort: "asc" } });
  if (!rows.length) return;
  await tx.invoiceAttachment.createMany({
    data: rows.map((row, sort) => ({ invoiceId: toInvoiceId, companyId: row.companyId, blockId: row.blockId, itemId: row.itemId, groupName: row.groupName, title: row.title, detail: row.detail, kind: row.kind, sort, createdById: userId })),
  });
}

// ---------------------------------------------------------------------
// Approve: the invoice's own copies
// ---------------------------------------------------------------------

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** Takes the location out of a photo's bytes, when it has one. */
export async function withoutLocation(data: Buffer, mime: string): Promise<{ data: Buffer; removed: boolean }> {
  if (mime === "image/jpeg") {
    const result = removeJpegLocation(data);
    return { data: Buffer.from(result.data), removed: result.removed };
  }
  if (mime === "image/png" || mime === "image/webp") {
    const cleaned = await pngOrWebpWithoutDetails(data);
    return cleaned ? { data: cleaned, removed: true } : { data, removed: false };
  }
  return { data, removed: false };
}

/**
 * Copies every attachment as it is now (Approve). Something gone from the
 * job since it was ticked is marked missing and left off. Returns how many
 * went, and what was missing, for History.
 */
export async function copyAttachments(ctx: RequestContext, invoiceId: string): Promise<{ copied: number; missing: string[]; locationRemoved: number }> {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(companyId, invoiceId);
  const rows = await db.invoiceAttachment.findMany({ where: { invoiceId, fileId: null }, orderBy: { sort: "asc" } });
  if (!rows.length || !invoice.projectId) return { copied: 0, missing: [], locationRemoved: 0 };
  const settings = await db.invoiceSettings.findUnique({ where: { companyId }, select: { removePhotoLocation: true } });
  const hooks = new Map<string, Awaited<ReturnType<NonNullable<ReturnType<typeof providers>[number]["jobAttachables"]>>>>();
  for (const block of providers(ctx)) hooks.set(block.id, await block.jobAttachables!());
  const taken = new Set((await db.invoiceAttachment.findMany({ where: { invoiceId, fileName: { not: null } }, select: { fileName: true } })).map((row) => row.fileName!.toLowerCase()));
  let copied = 0;
  let locationRemoved = 0;
  const missing: string[] = [];

  for (const row of rows) {
    const markMissing = async () => {
      missing.push(row.title);
      await db.invoiceAttachment.update({ where: { id: row.id }, data: { missing: true } });
    };
    try {
      const source = await hooks.get(row.blockId)?.file(ctx, invoice.projectId, row.itemId);
      const stored = source ? await db.storedFile.findFirst({ where: { id: source.fileId, companyId, deletedAt: null, purgedAt: null } }) : null;
      if (!source || !stored) {
        await markMissing();
        continue;
      }
      let data = await readStoredFile(stored);
      let removed = false;
      const isImage = stored.mime.startsWith("image/");
      if (isImage && settings?.removePhotoLocation) ({ data, removed } = await withoutLocation(data, stored.mime));
      const extension = EXTENSIONS[stored.mime] ?? stored.originalName?.match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toLowerCase() ?? "bin";
      const fileName = attachmentFileName(source.name, extension, taken);
      await db.$transaction(async (tx) => {
        // Photos get their smaller copies too, for the link's page; everything else is kept as it is.
        const file =
          isImage && data.length <= MAX_UPLOAD_BYTES
            ? await saveImageUpload(tx, { companyId, userId: ctx.userId, data, name: fileName }).then(async (saved) => {
                await tx.storedFile.update({ where: { id: saved.id }, data: { blockId: MOD, attachedAt: new Date() } });
                return saved;
              })
            : await saveGeneratedFile(tx, { companyId, userId: ctx.userId || null, blockId: MOD, data, mime: stored.mime, name: fileName, ext: extension });
        await tx.invoiceAttachment.update({
          where: { id: row.id },
          data: { fileId: file.id, fileName, mime: stored.mime, size: data.length, locationRemoved: removed, copiedAt: new Date(), missing: false },
        });
      });
      copied += 1;
      if (removed) locationRemoved += 1;
    } catch (error) {
      console.error(`[invoices] couldn't copy ${row.blockId} ${row.itemId} for invoice ${invoiceId}`, error);
      await markMissing();
    }
  }
  return { copied, missing, locationRemoved };
}

/** Who may download an attachment's copy inside Grid: someone who can see invoices in that business. */
export async function isAttachmentFile(companyId: string, fileId: string) {
  return !!(await db.invoiceAttachment.findFirst({ where: { companyId, fileId }, select: { id: true } }));
}
