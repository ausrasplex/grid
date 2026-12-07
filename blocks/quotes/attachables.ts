// The job's quotes that can go with an invoice (docs/invoices-block.md §3d):
// each sent or accepted quote (variations too) as the client saw it. The
// signed copy when it was signed in Grid, else the PDF that was sent, or
// the PDF of a quote made outside Grid.

import type { JobAttachable, JobAttachablesHook, RequestContext } from "@grid/core";
import { db } from "@grid/db";

const GROUP = "Quotes";
const PREFIX = "quote:";
const STATUS_WORDS: Record<string, string> = { SENT: "Sent", ACCEPTED: "Accepted" };

/** Each sendable quote on the job and the file that goes for it. */
async function jobQuoteFiles(ctx: RequestContext, projectId: string) {
  if (!ctx.companyId || !ctx.permissions.has("quotes.view")) return [];
  const quotes = await db.quote.findMany({
    where: { companyId: ctx.companyId, projectId, deletedAt: null, status: { in: ["SENT", "ACCEPTED"] } },
    include: { revisions: { orderBy: { sentAt: "desc" }, take: 1 } },
    orderBy: { number: "asc" },
  });
  if (!quotes.length) return [];
  const signed = await db.signRequest.findMany({
    where: { companyId: ctx.companyId, blockId: "quotes", refId: { in: quotes.map((quote) => quote.id) }, status: "SIGNED", signedPdfFileId: { not: null } },
    orderBy: { signedAt: "desc" },
    select: { refId: true, signedPdfFileId: true, signedAt: true },
  });
  const signedFor = new Map<string, { fileId: string; at: Date }>();
  for (const request of signed) if (!signedFor.has(request.refId)) signedFor.set(request.refId, { fileId: request.signedPdfFileId!, at: request.signedAt ?? new Date(0) });
  const rows = quotes.flatMap((quote) => {
    const signedCopy = signedFor.get(quote.id);
    const revision = quote.revisions[0];
    const fileId = signedCopy?.fileId ?? revision?.pdfFileId ?? quote.uploadedFileId;
    if (!fileId) return [];
    const which = signedCopy ? "signed" : revision ? `Rev ${revision.label}` : "uploaded";
    return [{ quote, fileId, which, at: signedCopy?.at ?? revision?.sentAt ?? quote.updatedAt }];
  });
  const files = await db.storedFile.findMany({ where: { id: { in: rows.map((row) => row.fileId) }, deletedAt: null, purgedAt: null }, select: { id: true, size: true } });
  const sizeOf = new Map(files.map((file) => [file.id, file.size]));
  return rows.flatMap((row) => (sizeOf.has(row.fileId) ? [{ ...row, size: sizeOf.get(row.fileId)! }] : []));
}

async function list(ctx: RequestContext, projectId: string): Promise<JobAttachable[]> {
  const rows = await jobQuoteFiles(ctx, projectId);
  return rows.map(({ quote, which, at, size }) => ({
    itemId: `${PREFIX}${quote.id}`,
    group: GROUP,
    title: `${quote.number} ${quote.title} (${which})`,
    detail: STATUS_WORDS[quote.status] ?? null,
    kind: "pdf",
    thumbUrl: null,
    size,
    at,
  }));
}

async function file(ctx: RequestContext, projectId: string, itemId: string) {
  if (!itemId.startsWith(PREFIX)) return null;
  const quoteId = itemId.slice(PREFIX.length);
  const row = (await jobQuoteFiles(ctx, projectId)).find((candidate) => candidate.quote.id === quoteId);
  return row ? { fileId: row.fileId, name: `${row.quote.number} ${row.quote.title}${row.which === "signed" ? " (signed)" : ""}` } : null;
}

export const jobAttachables: JobAttachablesHook = { list, file };
