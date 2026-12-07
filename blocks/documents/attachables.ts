// Job documents that can go with an invoice (docs/invoices-block.md §3d):
// the job's own documents and library documents pinned to it, each as its
// current version. A document that can't be downloaded is only offered to
// people who can change documents (the same rule as downloading it).

import type { JobAttachable, JobAttachablesHook, RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { canSeeJob } from "@grid/block-projects";
import { documentKind } from "./kinds";

const GROUP = "Job documents";
const PREFIX = "document:";

const withVersions = { versions: { orderBy: { createdAt: "desc" as const } } };

/** The documents on a job this person may send, each with its current version's file. */
async function jobFiles(ctx: RequestContext, projectId: string) {
  if (!ctx.companyId || !ctx.permissions.has("documents.view") || !(await canSeeJob(ctx, projectId))) return [];
  const companyId = ctx.companyId;
  const [own, links] = await Promise.all([
    db.libraryDocument.findMany({ where: { companyId, projectId, deletedAt: null }, include: withVersions }),
    db.documentLink.findMany({ where: { companyId, projectId, document: { deletedAt: null } }, include: { document: { include: withVersions } } }),
  ]);
  const canEdit = ctx.permissions.has("documents.edit");
  const documents = [...own, ...links.map((link) => link.document)].filter((document) => document.allowDownload || canEdit);
  const rows = documents.flatMap((document) => {
    const current = document.versions.find((version) => version.id === document.currentVersionId) ?? document.versions[0];
    return current ? [{ document, version: current }] : [];
  });
  const files = await db.storedFile.findMany({ where: { id: { in: rows.map((row) => row.version.fileId) }, deletedAt: null, purgedAt: null }, select: { id: true, mime: true, size: true, originalName: true } });
  const fileById = new Map(files.map((file) => [file.id, file]));
  return rows.flatMap((row) => {
    const file = fileById.get(row.version.fileId);
    return file ? [{ ...row, file }] : [];
  });
}

async function list(ctx: RequestContext, projectId: string): Promise<JobAttachable[]> {
  const rows = await jobFiles(ctx, projectId);
  return rows.map(({ document, version, file }) => {
    const kind = documentKind(file.mime);
    return {
      itemId: `${PREFIX}${document.id}`,
      group: GROUP,
      title: document.title,
      detail: [document.libraryId ? "Pinned from a library" : null, file.originalName].filter(Boolean).join(" · ") || null,
      kind: kind === "image" ? "image" : kind === "pdf" ? "pdf" : "file",
      thumbUrl: kind === "pdf" ? (version.status === "READY" ? `/api/documents/pages/${version.id}/thumb.jpg` : null) : kind === "image" ? `/api/files/${file.id}?v=thumb` : null,
      size: file.size,
      at: version.createdAt,
    };
  });
}

async function file(ctx: RequestContext, projectId: string, itemId: string) {
  if (!itemId.startsWith(PREFIX)) return null;
  const documentId = itemId.slice(PREFIX.length);
  const row = (await jobFiles(ctx, projectId)).find((candidate) => candidate.document.id === documentId);
  return row ? { fileId: row.file.id, name: row.document.title } : null;
}

export const jobAttachables: JobAttachablesHook = { list, file };
