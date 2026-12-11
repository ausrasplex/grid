// A report's PDF (docs/reports-block.md "The PDF"): drawn from the
// business's Document template for reports (`reports.report`), from the
// report's data with its photos inside. A sent version's PDF is kept and
// never drawn again; a draft's preview is drawn fresh, marked DRAFT. Shown
// inside Grid as page pictures, kept in <files>/.cache/reports/pdf/<id>/<key>.

import "server-only";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { badRequest, notFound, requireCompany, type RequestContext } from "@grid/core";
import { cacheRoot, db, getRenderingSettings, openStoredFile, pageDpi, pdfLongestSideInches, readStoredFile, renderPdfPages } from "@grid/db";
import { getClient } from "@grid/block-clients";
import type { JobView } from "@grid/block-projects";
import type { ReportDocData, ReportDocItem, ReportStandardLine } from "./doc/values";
import { getReport, hasStandardsLibrary, revisionLetter, type ReportJson, type StandardRefJson } from "./service";

export const REPORT_DOC_TYPE = "reports.report";

const dayText = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

/** A file as a data: URL for the PDF (Chromium loads nothing from outside). Photos already checked by Photos. */
async function photoDataUrl(fileId: string): Promise<string | null> {
  const file = await db.storedFile.findFirst({ where: { id: fileId, purgedAt: null } });
  if (!file) return null;
  try {
    const { stream, mime } = await openStoredFile(file, "display");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    return `data:${mime};base64,${Buffer.concat(chunks).toString("base64")}`;
  } catch {
    return null;
  }
}

const standardLine = (reference: StandardRefJson): ReportStandardLine => ({
  name: reference.name,
  bookTitle: reference.bookTitle,
  clause: reference.clause,
  clauseHeading: reference.clauseHeading,
  note: reference.note,
});

/** "Level 2 · Kitchen": the item's area (as the job names it) and room. */
function locationOf(job: JobView, item: ReportJson["items"][number]): string | null {
  const multiBuilding = new Set(job.areas.map((area) => area.buildingId)).size > 1;
  let areaName: string | null = null;
  if (item.buildingId) {
    const building = job.site.buildings.find((candidate) => candidate.id === item.buildingId);
    const level = building?.levels.find((candidate) => candidate.id === item.levelId);
    areaName = level ? (multiBuilding && building ? `${building.name} · ${level.name}` : level.name) : (building?.name ?? null);
  }
  return [areaName, item.room].filter(Boolean).join(" · ") || null;
}

/**
 * Everything the report's PDF shows, from the report as it is now. `sending`:
 * for the version about to go out (its letter, no DRAFT); else a preview.
 */
export async function buildDocData(ctx: RequestContext, report: ReportJson, job: JobView, options: { sending: boolean; revision: number }): Promise<ReportDocData> {
  // Standards only print with a Standards Block installed (decided 11 Dec 2026).
  const withStandards = hasStandardsLibrary(ctx);
  const [client, preparer] = await Promise.all([
    job.clientId && ctx.permissions.has("clients.view") ? getClient(ctx, job.clientId).catch(() => null) : Promise.resolve(null),
    db.user.findUnique({ where: { id: report.preparedById }, select: { email: true } }),
  ]);
  const items: ReportDocItem[] = await Promise.all(
    report.items.map(async (item, index) => ({
      number: index + 1,
      title: item.title,
      severity: item.severity ? { name: item.severity.name, colour: item.severity.colour } : null,
      location: locationOf(job, item),
      notes: item.notes,
      standards: withStandards ? item.standards.map(standardLine) : [],
      photos: await Promise.all(
        item.photos.map(async (photo) => ({
          src: await photoDataUrl(photo.fileId),
          fileId: photo.fileId,
          caption: photo.caption,
          date: dayText(photo.at.slice(0, 10)),
          tag: photo.tag,
        })),
      ),
    })),
  );
  return {
    number: report.number,
    revision: revisionLetter(options.revision),
    title: report.title,
    date: dayText(report.reportDate),
    draft: !options.sending,
    preparedBy: { name: report.preparedByName, email: preparer?.email ?? null, licence: report.licenceLabel },
    job: { name: job.name, number: job.jobNumber, siteAddress: job.site.address || null },
    client: client
      ? {
          name: client.name,
          businessName: client.business?.name ?? null,
          email: client.email ?? client.business?.email ?? null,
          phone: client.phone ?? client.business?.phone ?? null,
          address: client.address ?? client.business?.address ?? null,
        }
      : null,
    sections: report.sections.map((section) => ({ title: section.title, body: section.body })),
    standards: withStandards ? report.standards.map(standardLine) : [],
    items,
  };
}

/** Draws a report's PDF with the business's chosen template (the report's own, else the default). */
export async function renderReportPdf(companyId: string, data: ReportDocData, templateId: string | null, generatedBy: string | null): Promise<{ pdf: Buffer; templateVersionId: string | null }> {
  const { chooseTemplate, renderDocumentPdf } = await import("@grid/block-templates/documents");
  const chosen = await chooseTemplate(companyId, REPORT_DOC_TYPE, [templateId]);
  const pdf = await renderDocumentPdf({ companyId, docType: REPORT_DOC_TYPE, template: { versionId: chosen.versionId }, data, generatedBy });
  return { pdf, templateVersionId: chosen.versionId };
}

/** The editor's "Preview with" a real report: the last sent version as it was, or the draft as it is now. */
export async function reportDocData(ctx: RequestContext, reportId: string): Promise<ReportDocData> {
  const { report, job } = await getReport(ctx, reportId);
  if (report.status === "ISSUED") {
    const sent = await db.reportRevision.findFirst({ where: { reportId: report.id }, orderBy: { revision: "desc" } });
    if (sent) return withPhotosAgain(sent.snapshot as unknown as ReportDocData);
  }
  return buildDocData(ctx, report, job, { sending: false, revision: report.status === "DRAFT" ? report.revisionNumber + 1 : report.revisionNumber });
}

/** A kept snapshot doesn't keep the photos' pictures (they'd be huge): fetch them again to draw it. */
async function withPhotosAgain(data: ReportDocData): Promise<ReportDocData> {
  return {
    ...data,
    items: await Promise.all(data.items.map(async (item) => ({ ...item, photos: await Promise.all(item.photos.map(async (photo) => ({ ...photo, src: await photoDataUrl(photo.fileId) }))) }))),
  };
}

/** The data to keep with a sent version: everything but the photos' pictures. */
export function snapshotOf(data: ReportDocData): ReportDocData {
  return { ...data, items: data.items.map((item) => ({ ...item, photos: item.photos.map((photo) => ({ ...photo, src: null })) })) };
}

/**
 * The PDF to show or download: a sent version's kept PDF (`revision` = its
 * letter, else the latest), or the draft's preview drawn now.
 */
export async function reportPdfFile(ctx: RequestContext, reportId: string, revisionLabel: string | null) {
  const companyId = requireCompany(ctx);
  const { report, job } = await getReport(ctx, reportId);
  const revisions = await db.reportRevision.findMany({ where: { reportId: report.id }, orderBy: { revision: "desc" } });
  const wanted = revisionLabel ? revisions.find((revision) => revisionLetter(revision.revision) === revisionLabel) : report.status === "ISSUED" ? revisions[0] : null;
  if (revisionLabel && !wanted) throw notFound("That version of the report isn't there");
  if (wanted) {
    const label = `Rev ${revisionLetter(wanted.revision)}`;
    const filename = `${report.number} ${label} ${report.title}.pdf`;
    if (wanted.pdfFileId) {
      const file = await db.storedFile.findFirst({ where: { id: wanted.pdfFileId, companyId } });
      if (file) return { pdf: await readStoredFile(file), filename, label, report };
    }
    // The kept PDF is missing: draw the frozen snapshot again.
    const data = await withPhotosAgain(wanted.snapshot as unknown as ReportDocData);
    const { pdf } = await renderReportPdf(companyId, data, report.templateId, report.preparedByName);
    return { pdf, filename, label, report };
  }
  if (!report.items.length && !report.sections.length) throw badRequest("Add a Section or an item first: there's nothing to show yet");
  const data = await buildDocData(ctx, report, job, { sending: false, revision: report.revisionNumber + 1 });
  const { pdf } = await renderReportPdf(companyId, data, report.templateId, report.preparedByName);
  return { pdf, filename: `${report.number} ${report.title} (draft).pdf`, label: "Draft preview", report };
}

// ---------------------------------------------------------------- inside Grid

const RENDERS_KEPT = 3;
const folderFor = (reportId: string, key?: string) => (key ? cacheRoot("reports", "pdf", reportId, key) : cacheRoot("reports", "pdf", reportId));

const pdfResponse = (pdf: Buffer, filename: string, download: boolean) =>
  new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/[^\w.\- ]/g, "")}"`,
      "cache-control": "private, no-store",
    },
  });

/** The PDF file itself (Download). */
export async function reportPdf(ctx: RequestContext, reportId: string, options: { revision: string | null; download: boolean }) {
  const { pdf, filename } = await reportPdfFile(ctx, reportId, options.revision);
  return pdfResponse(pdf, filename, options.download);
}

/** The PDF's pages as pictures, for PageViewer. */
export async function reportPdfPages(ctx: RequestContext, reportId: string, revision: string | null) {
  const { pdf, filename, label, report } = await reportPdfFile(ctx, reportId, revision);
  const { quotes: level } = await getRenderingSettings();
  const key = createHash("sha256").update(pdf).update(level).digest("hex").slice(0, 24);
  const folder = folderFor(report.id, key);
  let sizes = await readFile(/*turbopackIgnore: true*/ path.join(folder, "sizes.json"), "utf8")
    .then((text) => JSON.parse(text) as [number, number][])
    .catch(() => null);
  if (!sizes) {
    const work = await mkdtemp(path.join(tmpdir(), "grid-report-pdf-"));
    try {
      const file = path.join(work, "report.pdf");
      await writeFile(file, pdf);
      sizes = await renderPdfPages(file, folder, { dpi: pageDpi(level, await pdfLongestSideInches(file)), timeoutMs: 2 * 60_000 });
      await writeFile(/*turbopackIgnore: true*/ path.join(folder, "sizes.json"), JSON.stringify(sizes));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
    const others = await readdir(folderFor(report.id), { withFileTypes: true }).catch(() => []);
    const dated = await Promise.all(
      others.filter((entry) => entry.isDirectory() && entry.name !== key).map(async (entry) => ({ name: entry.name, at: (await stat(folderFor(report.id, entry.name)).catch(() => null))?.mtimeMs ?? 0 })),
    );
    for (const old of dated.sort((first, second) => second.at - first.at).slice(RENDERS_KEPT - 1)) await rm(folderFor(report.id, old.name), { recursive: true, force: true });
  }
  return { key, pages: sizes, filename, label, number: report.number, title: report.title };
}

/** One page picture ("p2.jpg"). A key's pictures never change, so phones keep them. */
export async function reportPageResponse(ctx: RequestContext, reportId: string, key: string, name: string) {
  if (!/^[0-9a-f]{24}$/.test(key) || !/^p\d{1,4}\.jpg$/.test(name)) throw notFound();
  const companyId = requireCompany(ctx);
  if (!(await db.report.findFirst({ where: { id: reportId, companyId, deletedAt: null }, select: { id: true } }))) throw notFound();
  const full = path.join(folderFor(reportId, key), name);
  try {
    const stats = await stat(/*turbopackIgnore: true*/ full);
    return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ full)) as ReadableStream, {
      headers: { "content-type": "image/jpeg", "content-length": String(stats.size), "cache-control": "private, max-age=31536000, immutable" },
    });
  } catch {
    throw notFound();
  }
}

/** A deleted report or job: its page pictures go too. */
export async function dropCache(reportIds: string[]) {
  for (const id of reportIds) await rm(folderFor(id), { recursive: true, force: true });
}
