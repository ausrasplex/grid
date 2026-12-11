// Reports on a job (docs/reports-block.md): the report, its items (one
// issue each, with photos, a Title, Severity, Location, Notes and Standards)
// and Standards references on the whole report. Everything is the business's
// own (ctx.companyId) and needs the job. A sent report is frozen: Edit
// makes the next revision (sending.ts).

import { app, badRequest, hasStandardsLibrary as coreHasStandardsLibrary, notFound, requireCompany, type RequestContext, type StandardClause } from "@grid/core";
import { audit, db, numberFloor, type Tx } from "@grid/db";
import { getProject, type JobView } from "@grid/block-projects";
import { jobPhotosByIds, type JobPhotoView } from "@grid/block-photos";
import { splitStandardName, standardName } from "./standards-text";
import type { ItemInput, NewReportInput, ReportInput, SectionInput, StandardRefInput } from "./validation";

const MOD = "reports";

/** "R-1001" */
export const reportNumber = (number: number) => `R-${number}`;
/** Rev A, Rev B… (0 = never issued: no letter). */
export const revisionLetter = (revision: number) => (revision > 0 ? String.fromCharCode(64 + Math.min(revision, 26)) : null);

const FIRST_NUMBER = 1001;

// ---------------------------------------------------------------- shapes

export interface ReportListRow {
  id: string;
  number: string;
  title: string;
  reportDate: string;
  status: "DRAFT" | "ISSUED";
  revision: string | null;
  itemCount: number;
  preparedByName: string;
  updatedAt: string;
}

export interface StandardRefJson {
  id: string;
  standardId: string | null;
  bookTitle: string | null;
  code: string;
  version: string | null;
  /** "AS/NZS 3000:2018" */
  name: string;
  clause: string | null;
  clauseHeading: string | null;
  note: string | null;
  /** Came from a Standards library Block: open it there. */
  sourceBlockId: string | null;
  sourceReference: string | null;
}

export interface ReportPhotoJson {
  id: string;
  fileId: string;
  caption: string | null;
  tag: "NONE" | "BEFORE" | "AFTER";
  at: string;
  by: string;
  buildingId: string | null;
  levelId: string | null;
  width: number | null;
  height: number | null;
  pinned: boolean;
}

export interface ReportSectionJson {
  id: string;
  title: string;
  body: string;
}

export interface ReportItemJson {
  id: string;
  position: number;
  title: string;
  titleId: string | null;
  severity: { id: string | null; name: string; colour: string } | null;
  buildingId: string | null;
  levelId: string | null;
  room: string | null;
  notes: string | null;
  showPlanSpot: boolean;
  photos: ReportPhotoJson[];
  /** Photos on the item that have since been deleted from the job. */
  missingPhotos: number;
  standards: StandardRefJson[];
}

export interface ReportJson {
  id: string;
  projectId: string;
  number: string;
  title: string;
  reportDate: string;
  preparedById: string;
  preparedByName: string;
  /** Titled writing at the start of the report ("Attendance", "Recommendations"). */
  sections: ReportSectionJson[];
  status: "DRAFT" | "ISSUED";
  /** The last sent version's letter ("A"), or null when never sent. */
  revision: string | null;
  /** The last sent version's number (0: never sent). */
  revisionNumber: number;
  issuedAt: string | null;
  /** The licence that prints under "Prepared by", copied from the preparer's Wallet. */
  licenceId: string | null;
  licenceLabel: string | null;
  /** The Document template it's drawn with (null: the business's default). */
  templateId: string | null;
  /** Sent versions, newest first. */
  sentVersions: { revision: string; sentAt: string; sentHow: string; sentTo: string | null; sentBy: string }[];
  standards: StandardRefJson[];
  items: ReportItemJson[];
  updatedAt: string;
}

const day = (date: Date) => date.toISOString().slice(0, 10);

/** Today in the server's time zone (TZ), as the report's default date. */
function today(): string {
  return new Date().toLocaleDateString("en-CA");
}

// ---------------------------------------------------------------- reading

async function jobFor(ctx: RequestContext, projectId: string, forChange: boolean): Promise<JobView> {
  const job = await getProject(ctx, projectId);
  if (forChange && job.archivedAt) throw badRequest("This job is archived: restore it to change its reports");
  return job;
}

/** One of this business's reports (not deleted), and checks you can see its job. */
async function reportFor(ctx: RequestContext, reportId: string, forChange: boolean) {
  const companyId = requireCompany(ctx);
  const report = /^[0-9a-f-]{36}$/.test(reportId) ? await db.report.findFirst({ where: { id: reportId, companyId, deletedAt: null } }) : null;
  if (!report) throw notFound("Report not found");
  const job = await jobFor(ctx, report.projectId, forChange);
  if (forChange && report.status === "ISSUED") throw badRequest("This report has been sent, so it can't be changed. Tap Edit to make a new revision.");
  return { report, job };
}

async function itemFor(ctx: RequestContext, itemId: string) {
  const companyId = requireCompany(ctx);
  const item = /^[0-9a-f-]{36}$/.test(itemId) ? await db.reportItem.findFirst({ where: { id: itemId, companyId } }) : null;
  if (!item) throw notFound("That item isn't on the report any more");
  const { report, job } = await reportFor(ctx, item.reportId, true);
  return { item, report, job };
}

export async function listReports(ctx: RequestContext, projectId: string): Promise<ReportListRow[]> {
  const companyId = requireCompany(ctx);
  const job = await jobFor(ctx, projectId, false);
  const reports = await db.report.findMany({
    where: { companyId, projectId, deletedAt: null },
    orderBy: [{ reportDate: "desc" }, { number: "desc" }],
    include: { _count: { select: { items: true } } },
  });
  // A title with {placeholders} shows filled, as on the PDF (docs/reports-block.md "Placeholders").
  const filled = new Map<string, string>();
  if (reports.some((report) => report.title.includes("{"))) {
    const [{ reportTextFacts }, { fillReportText, reportTextValues }] = await Promise.all([import("./pdf"), import("./text-placeholders")]);
    for (const report of reports.filter((entry) => entry.title.includes("{"))) {
      const { report: full } = await getReport(ctx, report.id);
      const { facts } = await reportTextFacts(ctx, full, job);
      filled.set(report.id, fillReportText(report.title, reportTextValues(facts)));
    }
  }
  return reports.map((report) => ({
    id: report.id,
    number: reportNumber(report.number),
    title: filled.get(report.id) ?? report.title,
    reportDate: day(report.reportDate),
    status: report.status,
    revision: revisionLetter(report.revision),
    itemCount: report._count.items,
    preparedByName: report.preparedByName,
    updatedAt: report.updatedAt.toISOString(),
  }));
}

const toRef = (reference: {
  id: string;
  standardId: string | null;
  bookTitle: string | null;
  code: string;
  version: string | null;
  clause: string | null;
  clauseHeading: string | null;
  note: string | null;
  sourceBlockId: string | null;
  sourceReference: string | null;
}): StandardRefJson => ({
  id: reference.id,
  standardId: reference.standardId,
  bookTitle: reference.bookTitle,
  code: reference.code,
  version: reference.version,
  name: standardName(reference.code, reference.version),
  clause: reference.clause,
  clauseHeading: reference.clauseHeading,
  note: reference.note,
  sourceBlockId: reference.sourceBlockId,
  sourceReference: reference.sourceReference,
});

const toPhoto = (photo: JobPhotoView): ReportPhotoJson => ({
  id: photo.id,
  fileId: photo.fileId,
  caption: photo.caption,
  tag: photo.tag,
  at: photo.at.toISOString(),
  by: photo.by,
  buildingId: photo.buildingId,
  levelId: photo.levelId,
  width: photo.width,
  height: photo.height,
  pinned: !!photo.pin,
});

/** The whole report, items, photos and Standards included. */
export async function getReport(ctx: RequestContext, reportId: string): Promise<{ report: ReportJson; job: JobView }> {
  const { report, job } = await reportFor(ctx, reportId, false);
  const [sections, items, references, revisions] = await Promise.all([
    db.reportSection.findMany({ where: { reportId: report.id }, orderBy: { position: "asc" }, select: { id: true, title: true, body: true } }),
    db.reportItem.findMany({ where: { reportId: report.id }, orderBy: { position: "asc" }, include: { photos: { orderBy: { position: "asc" } } } }),
    db.reportStandardRef.findMany({ where: { reportId: report.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.reportRevision.findMany({ where: { reportId: report.id }, orderBy: { revision: "desc" }, select: { revision: true, sentAt: true, sentHow: true, sentTo: true, sentById: true } }),
  ]);
  const senders = new Map((await db.user.findMany({ where: { id: { in: [...new Set(revisions.map((revision) => revision.sentById))] } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]));
  const photos = await jobPhotosByIds(ctx, report.projectId, items.flatMap((item) => item.photos.map((photo) => photo.photoId)));
  const photoById = new Map(photos.map((photo) => [photo.id, photo]));
  return {
    job,
    report: {
      id: report.id,
      projectId: report.projectId,
      number: reportNumber(report.number),
      title: report.title,
      reportDate: day(report.reportDate),
      preparedById: report.preparedById,
      preparedByName: report.preparedByName,
      sections,
      status: report.status,
      revision: revisionLetter(report.revision),
      revisionNumber: report.revision,
      issuedAt: report.issuedAt?.toISOString() ?? null,
      licenceId: report.licenceId,
      licenceLabel: report.licenceLabel,
      templateId: report.templateId,
      sentVersions: revisions.map((revision) => ({
        revision: revisionLetter(revision.revision) ?? "A",
        sentAt: revision.sentAt.toISOString(),
        sentHow: revision.sentHow,
        sentTo: revision.sentTo,
        sentBy: senders.get(revision.sentById) ?? "Someone",
      })),
      standards: references.filter((reference) => !reference.itemId).map(toRef),
      items: items.map((item) => {
        const itemPhotos = item.photos.map((photo) => photoById.get(photo.photoId)).filter((photo): photo is JobPhotoView => !!photo);
        return {
          id: item.id,
          position: item.position,
          title: item.title,
          titleId: item.titleId,
          severity: item.severityName ? { id: item.severityId, name: item.severityName, colour: item.severityColour ?? "GREY" } : null,
          buildingId: item.buildingId,
          levelId: item.levelId,
          room: item.room,
          notes: item.notes,
          showPlanSpot: item.showPlanSpot,
          photos: itemPhotos.map(toPhoto),
          missingPhotos: item.photos.length - itemPhotos.length,
          standards: references.filter((reference) => reference.itemId === item.id).map(toRef),
        };
      }),
      updatedAt: report.updatedAt.toISOString(),
    },
  };
}

// ---------------------------------------------------------------- reports

/** One more than the highest this business has used (deleted ones included), never below R-1001. */
async function nextNumber(tx: Tx, companyId: string): Promise<number> {
  const [last, floor] = await Promise.all([tx.report.aggregate({ where: { companyId }, _max: { number: true } }), numberFloor(tx, companyId, "report")]);
  return Math.max(FIRST_NUMBER, (last._max.number ?? 0) + 1, floor + 1);
}

export async function createReport(ctx: RequestContext, projectId: string, input: NewReportInput): Promise<{ id: string }> {
  const companyId = requireCompany(ctx);
  const job = await jobFor(ctx, projectId, true);
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
  const report = await db.$transaction(async (tx) => {
    const number = await nextNumber(tx, companyId);
    const created = await tx.report.create({
      data: {
        companyId,
        projectId: job.id,
        number,
        title: input.title,
        reportDate: new Date(`${input.reportDate ?? today()}T00:00:00Z`),
        preparedById: ctx.userId,
        preparedByName: me?.name ?? "Someone",
        createdById: ctx.userId,
      },
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: job.id, entityType: "Report", entityId: created.id, action: "created", diff: { number: reportNumber(number), title: input.title } });
    return created;
  });
  await app().events.emit("reports.created", { reportId: report.id, projectId: job.id }, { emittedBy: MOD, companyId, actorId: ctx.userId });
  return { id: report.id };
}

export async function updateReport(ctx: RequestContext, reportId: string, input: ReportInput) {
  const companyId = requireCompany(ctx);
  const { report } = await reportFor(ctx, reportId, true);
  const data = {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.reportDate !== undefined ? { reportDate: new Date(`${input.reportDate}T00:00:00Z`) } : {}),
  };
  await db.$transaction(async (tx) => {
    await tx.report.update({ where: { id: report.id }, data });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: report.projectId,
      entityType: "Report",
      entityId: report.id,
      action: "updated",
      diff: { number: reportNumber(report.number), changed: Object.keys(data) },
    });
  });
  return getReport(ctx, report.id).then((result) => result.report);
}

// ---------------------------------------------------------------- sections

/** Starting suggestions for a section's title; the business's own used ones come first. */
export const SECTION_TITLE_SUGGESTIONS = ["Attendance", "Scope", "Findings", "Recommendations", "Limitations"] as const;

/** Section titles to offer: ones this business has used (most used first), then the starting set. */
export async function sectionTitleSuggestions(ctx: RequestContext): Promise<string[]> {
  const companyId = requireCompany(ctx);
  const used = await db.reportSection.groupBy({ by: ["title"], where: { companyId, title: { not: "" } }, _count: { _all: true } });
  const titles = [...used.sort((first, second) => second._count._all - first._count._all).map((row) => row.title), ...SECTION_TITLE_SUGGESTIONS];
  const seen = new Set<string>();
  return titles.filter((title) => {
    const key = title.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Sets the report's Sections, in the order given. Empty ones (no title, no words) are dropped. */
export async function setSections(ctx: RequestContext, reportId: string, sections: SectionInput[]): Promise<ReportSectionJson[]> {
  const companyId = requireCompany(ctx);
  const { report } = await reportFor(ctx, reportId, true);
  const kept = sections.filter((section) => section.title || section.body);
  await db.$transaction(async (tx) => {
    const before = await tx.reportSection.findMany({ where: { reportId: report.id }, orderBy: { position: "asc" }, select: { title: true } });
    await tx.reportSection.deleteMany({ where: { reportId: report.id } });
    if (kept.length) await tx.reportSection.createMany({ data: kept.map((section, position) => ({ reportId: report.id, companyId, position, title: section.title, body: section.body })) });
    await tx.report.update({ where: { id: report.id }, data: { updatedAt: new Date() } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: report.projectId,
      entityType: "Report",
      entityId: report.id,
      action: "sections_changed",
      diff: { number: reportNumber(report.number), before: before.map((section) => section.title), after: kept.map((section) => section.title) },
    });
  });
  return db.reportSection.findMany({ where: { reportId: report.id }, orderBy: { position: "asc" }, select: { id: true, title: true, body: true } });
}

// ---------------------------------------------------------------- items

/** The severity tag to copy onto an item, checked to be this business's (a hidden one is fine if it's already on it). */
async function severityFor(tx: Tx, companyId: string, severityId: string, current: string | null) {
  const severity = await tx.reportSeverity.findFirst({ where: { id: severityId, companyId }, select: { id: true, name: true, colour: true, hiddenAt: true } });
  if (!severity || (severity.hiddenAt && severity.id !== current)) throw badRequest("Pick a severity from the list");
  return { severityId: severity.id, severityName: severity.name, severityColour: severity.colour };
}

async function titleIdFor(tx: Tx, companyId: string, titleId: string | null | undefined) {
  if (!titleId) return null;
  const title = await tx.reportTitle.findFirst({ where: { id: titleId, companyId }, select: { id: true } });
  return title?.id ?? null;
}

/** An area on this job, or nothing (an area the job doesn't cover is refused). */
function cleanArea(job: JobView, buildingId: string | null | undefined, levelId: string | null | undefined) {
  if (!buildingId) return { buildingId: null, levelId: null };
  const building = job.site.buildings.find((candidate) => candidate.id === buildingId);
  if (!building) throw badRequest("Pick a building on this site");
  if (levelId && !building.levels.some((level) => level.id === levelId)) throw badRequest("Pick a level in that building");
  return { buildingId, levelId: levelId ?? null };
}

/** The photos to keep on an item: this job's, that you can see, in the order given. */
async function checkedPhotos(ctx: RequestContext, projectId: string, photoIds: string[]) {
  const photos = await jobPhotosByIds(ctx, projectId, photoIds);
  if (photos.length !== new Set(photoIds).size) throw badRequest("One of those photos isn't on this job any more");
  return photos;
}

async function writePhotos(tx: Tx, itemId: string, photoIds: string[]) {
  await tx.reportItemPhoto.deleteMany({ where: { itemId } });
  if (photoIds.length) await tx.reportItemPhoto.createMany({ data: [...new Set(photoIds)].map((photoId, position) => ({ itemId, photoId, position })) });
}

export async function addItem(ctx: RequestContext, reportId: string, input: ItemInput): Promise<ReportItemJson> {
  const companyId = requireCompany(ctx);
  const { report, job } = await reportFor(ctx, reportId, true);
  if (!input.title) throw badRequest("Give the item a title");
  const photos = input.photoIds?.length ? await checkedPhotos(ctx, job.id, input.photoIds) : [];
  // Location: the first photo's area, unless one was picked.
  const area = input.buildingId !== undefined ? cleanArea(job, input.buildingId, input.levelId) : { buildingId: photos[0]?.buildingId ?? null, levelId: photos[0]?.levelId ?? null };
  const itemId = await db.$transaction(async (tx) => {
    const last = await tx.reportItem.aggregate({ where: { reportId: report.id }, _max: { position: true } });
    const item = await tx.reportItem.create({
      data: {
        reportId: report.id,
        companyId,
        position: (last._max.position ?? 0) + 1,
        title: input.title!,
        titleId: await titleIdFor(tx, companyId, input.titleId),
        ...(input.severityId ? await severityFor(tx, companyId, input.severityId, null) : {}),
        ...area,
        room: input.room ?? null,
        notes: input.notes ?? null,
        showPlanSpot: input.showPlanSpot ?? true,
        createdById: ctx.userId,
      },
    });
    await writePhotos(tx, item.id, photos.map((photo) => photo.id));
    await tx.report.update({ where: { id: report.id }, data: { updatedAt: new Date() } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: report.projectId,
      entityType: "ReportItem",
      entityId: item.id,
      action: "added",
      diff: { report: reportNumber(report.number), title: item.title, photos: photos.length },
    });
    return item.id;
  });
  return itemJson(ctx, reportId, itemId);
}

export async function updateItem(ctx: RequestContext, itemId: string, input: ItemInput): Promise<ReportItemJson> {
  const companyId = requireCompany(ctx);
  const { item, report, job } = await itemFor(ctx, itemId);
  const photos = input.photoIds ? await checkedPhotos(ctx, job.id, input.photoIds) : null;
  await db.$transaction(async (tx) => {
    const severity =
      input.severityId === undefined
        ? {}
        : input.severityId === null
          ? { severityId: null, severityName: null, severityColour: null }
          : await severityFor(tx, companyId, input.severityId, item.severityId);
    const data = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.titleId !== undefined ? { titleId: await titleIdFor(tx, companyId, input.titleId) } : {}),
      ...severity,
      ...(input.buildingId !== undefined ? cleanArea(job, input.buildingId, input.levelId) : {}),
      ...(input.room !== undefined ? { room: input.room } : {}),
        ...(input.showPlanSpot !== undefined ? { showPlanSpot: input.showPlanSpot } : {}),
    };
    await tx.reportItem.update({ where: { id: item.id }, data });
    if (photos) await writePhotos(tx, item.id, photos.map((photo) => photo.id));
    await tx.report.update({ where: { id: report.id }, data: { updatedAt: new Date() } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: report.projectId,
      entityType: "ReportItem",
      entityId: item.id,
      action: "updated",
      diff: { report: reportNumber(report.number), title: input.title ?? item.title, changed: [...Object.keys(data), ...(photos ? ["photos"] : [])] },
    });
  });
  return itemJson(ctx, report.id, item.id);
}

/** Takes an item off a draft report (drafts only: nothing has gone out yet). */
export async function removeItem(ctx: RequestContext, itemId: string) {
  const companyId = requireCompany(ctx);
  const { item, report } = await itemFor(ctx, itemId);
  await db.$transaction(async (tx) => {
    await tx.reportItem.delete({ where: { id: item.id } });
    await tx.report.update({ where: { id: report.id }, data: { updatedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "ReportItem", entityId: item.id, action: "removed", diff: { report: reportNumber(report.number), title: item.title } });
  });
  return { id: item.id, removed: true };
}

/** Puts the items in the order given. */
export async function reorderItems(ctx: RequestContext, reportId: string, itemIds: string[]) {
  const companyId = requireCompany(ctx);
  const { report } = await reportFor(ctx, reportId, true);
  await db.$transaction(async (tx) => {
    const items = await tx.reportItem.findMany({ where: { reportId: report.id }, select: { id: true }, orderBy: { position: "asc" } });
    const known = new Set(items.map((item) => item.id));
    if (itemIds.length !== known.size || itemIds.some((id) => !known.has(id))) throw badRequest("The report has changed: reload and try again");
    for (const [index, id] of itemIds.entries()) await tx.reportItem.update({ where: { id }, data: { position: index + 1 } });
    await tx.report.update({ where: { id: report.id }, data: { updatedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "Report", entityId: report.id, action: "items_reordered", diff: { number: reportNumber(report.number) } });
  });
  return getReport(ctx, report.id).then((result) => result.report);
}

async function itemJson(ctx: RequestContext, reportId: string, itemId: string): Promise<ReportItemJson> {
  const { report } = await getReport(ctx, reportId);
  const item = report.items.find((candidate) => candidate.id === itemId);
  if (!item) throw notFound("That item isn't on the report any more");
  return item;
}

// ---------------------------------------------------------------- Standards references

/**
 * Sets the Standards on the whole report (itemId null) or on one item, in
 * the order given. A reference picked from a saved book copies the book's
 * title, code and version in, so the report keeps them even if the book changes.
 */
export async function setStandards(ctx: RequestContext, reportId: string, itemId: string | null, references: StandardRefInput[]): Promise<StandardRefJson[]> {
  const companyId = requireCompany(ctx);
  const { report } = await reportFor(ctx, reportId, true);
  if (itemId && !(await db.reportItem.findFirst({ where: { id: itemId, reportId: report.id }, select: { id: true } }))) throw notFound("That item isn't on the report any more");
  const bookIds = [...new Set(references.map((reference) => reference.standardId).filter((id): id is string => !!id))];
  const books = await db.reportStandard.findMany({ where: { companyId, id: { in: bookIds } } });
  const bookById = new Map(books.map((book) => [book.id, book]));
  const rows = references.map((reference, position) => {
    // From a Standards library (docs/standards-block.md): its details are copied as picked, like a typed one.
    const fromLibrary = !!(reference.sourceBlockId && reference.sourceReference);
    const book = reference.standardId && !fromLibrary ? bookById.get(reference.standardId) : undefined;
    if (reference.standardId && !fromLibrary && !book) throw badRequest("Pick a Standard from the list");
    // Typed: "AS/NZS 3017:2022" in the code box is split into code and version.
    const typed = book ? null : splitStandardName(reference.code ?? "", reference.version);
    const code = book?.code ?? typed?.code;
    if (!code) throw badRequest("Pick a Standard or type its code");
    return {
      companyId,
      reportId: report.id,
      itemId,
      position,
      standardId: book?.id ?? null,
      bookTitle: book ? book.title || null : (reference.bookTitle ?? null),
      code,
      version: book ? book.version || null : typed?.version || null,
      clause: reference.clause ?? null,
      clauseHeading: reference.clauseHeading ?? null,
      note: reference.note ?? null,
      sourceBlockId: fromLibrary ? reference.sourceBlockId! : null,
      sourceReference: fromLibrary ? reference.sourceReference! : null,
    };
  });
  await db.$transaction(async (tx) => {
    const before = await tx.reportStandardRef.findMany({ where: { reportId: report.id, itemId }, select: { code: true, version: true, clause: true } });
    await tx.reportStandardRef.deleteMany({ where: { reportId: report.id, itemId } });
    if (rows.length) await tx.reportStandardRef.createMany({ data: rows });
    await tx.report.update({ where: { id: report.id }, data: { updatedAt: new Date() } });
    const line = (reference: { code: string; version: string | null; clause: string | null }) => [standardName(reference.code, reference.version), reference.clause].filter(Boolean).join(" ");
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: report.projectId,
      entityType: itemId ? "ReportItem" : "Report",
      entityId: itemId ?? report.id,
      action: "standards_changed",
      diff: { report: reportNumber(report.number), before: before.map(line), after: rows.map(line) },
    });
  });
  const saved = await db.reportStandardRef.findMany({ where: { reportId: report.id, itemId }, orderBy: { position: "asc" } });
  return saved.map(toRef);
}

// ---------------------------------------------------------------- suggestions

/**
 * Rooms to suggest for an item's Location: ones already used on this job's
 * reports, then rooms other Blocks know for the job (Handover, through the
 * core jobRooms hook). Most used first.
 */
export async function roomSuggestions(ctx: RequestContext, projectId: string): Promise<string[]> {
  const companyId = requireCompany(ctx);
  await jobFor(ctx, projectId, false);
  const used = await db.reportItem.groupBy({ by: ["room"], where: { companyId, room: { not: null }, report: { projectId, deletedAt: null } }, _count: { _all: true } });
  const rooms = used.sort((first, second) => second._count._all - first._count._all).map((row) => row.room!);
  const registry = app().registry;
  for (const block of registry.blocks) {
    if (!block.jobRooms || !ctx.enabledBlocks.has(block.id)) continue;
    rooms.push(...(await (await block.jobRooms())(companyId, projectId)));
  }
  const seen = new Set<string>();
  return rooms.filter((room) => {
    const key = room.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Is a Standards library switched on for this business (the Search Standards box)? */
/** Is a Standards library on? (Now in core, for every Block; kept here for Reports' callers.) */
export const hasStandardsLibrary = coreHasStandardsLibrary;

export type FoundClause = StandardClause & { sourceBlockId: string; openUrl: string };

/**
 * Searches every Standards library the business has on (the Standards
 * Block). From a report, its job's editions come first (`projectId`).
 */
export async function searchStandards(ctx: RequestContext, text: string, projectId?: string | null): Promise<FoundClause[]> {
  const found: FoundClause[] = [];
  for (const block of app().registry.blocks) {
    if (!block.standardsLookup || !ctx.enabledBlocks.has(block.id)) continue;
    const hook = await block.standardsLookup();
    found.push(...(await hook.search(ctx, text, { projectId })).map((clause) => ({ ...clause, sourceBlockId: block.id, openUrl: hook.open(clause.reference) })));
  }
  return found;
}

/** Where a library reference opens (the Standards Block's clause page), or null for a typed one. */
export async function libraryLinks(ctx: RequestContext, references: { sourceBlockId: string | null; sourceReference: string | null }[]): Promise<Record<string, string>> {
  const links: Record<string, string> = {};
  for (const reference of references) {
    if (!reference.sourceBlockId || !reference.sourceReference || !ctx.enabledBlocks.has(reference.sourceBlockId)) continue;
    const block = app().registry.blocks.find((candidate) => candidate.id === reference.sourceBlockId);
    if (!block?.standardsLookup) continue;
    links[reference.sourceReference] = (await block.standardsLookup()).open(reference.sourceReference);
  }
  return links;
}
