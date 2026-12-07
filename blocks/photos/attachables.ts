// Photos that can go with an invoice (docs/invoices-block.md §3d): the
// business's own photos on the job, newest first. Invoices asks through the
// core `jobAttachables` hook and copies the one it's given when the invoice
// is approved.

import type { JobAttachable, JobAttachablesHook, RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { getProject } from "@grid/block-projects";

const GROUP = "Photos";
const PREFIX = "photo:";
const TAG_WORDS = { NONE: null, BEFORE: "Before", AFTER: "After" } as const;
const shortDay = (date: Date) => date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

async function list(ctx: RequestContext, projectId: string): Promise<JobAttachable[]> {
  if (!ctx.companyId || !ctx.permissions.has("photos.view")) return [];
  const job = await getProject(ctx, projectId);
  const areaName = new Map(job.areas.map((area) => [`${area.buildingId}:${area.levelId ?? ""}`, area.levelName ?? area.buildingName]));
  const buildingName = new Map(job.site.buildings.map((building) => [building.id, building.name]));
  const photos = await db.jobPhoto.findMany({
    // Only this business's own: another trade's shared photos aren't yours to send.
    where: { projectId, companyId: ctx.companyId, deletedAt: null },
    orderBy: { takenAt: "desc" },
    take: 1000,
  });
  const files = await db.storedFile.findMany({ where: { id: { in: photos.map((photo) => photo.fileId) } }, select: { id: true, size: true } });
  const sizeOf = new Map(files.map((file) => [file.id, file.size]));
  return photos.map((photo) => {
    const tag = TAG_WORDS[photo.tag];
    const where = photo.buildingId ? (areaName.get(`${photo.buildingId}:${photo.levelId ?? ""}`) ?? buildingName.get(photo.buildingId) ?? null) : null;
    return {
      itemId: `${PREFIX}${photo.id}`,
      group: GROUP,
      title: [tag, photo.caption].filter(Boolean).join(": ") || "Photo",
      detail: [where, shortDay(photo.takenAt)].filter(Boolean).join(" · "),
      kind: "image",
      thumbUrl: `/api/files/${photo.fileId}?v=thumb`,
      size: sizeOf.get(photo.fileId) ?? null,
      at: photo.takenAt,
    };
  });
}

async function file(ctx: RequestContext, projectId: string, itemId: string) {
  if (!ctx.companyId || !itemId.startsWith(PREFIX)) return null;
  const photo = await db.jobPhoto.findFirst({ where: { id: itemId.slice(PREFIX.length), projectId, companyId: ctx.companyId, deletedAt: null, purgedAt: null } });
  if (!photo) return null;
  const tag = TAG_WORDS[photo.tag];
  const words = [tag, photo.caption].filter(Boolean).join(" ") || "Photo";
  return { fileId: photo.fileId, name: `${words} ${photo.takenAt.toISOString().slice(0, 10)}` };
}

export const jobAttachables: JobAttachablesHook = { list, file };
