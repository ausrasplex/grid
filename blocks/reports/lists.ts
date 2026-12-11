// Settings › Reports (docs/reports-block.md "Settings › Reports"): the
// business's Titles, Severity tags and Standards books, each started with a
// sensible set the first time anyone looks, and the Checklist switch.
// Hide, never delete: reports that used one keep their own copy of the words.

import { badRequest, conflict, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Tx } from "@grid/db";
import { splitStandardName, standardName } from "./standards-text";
import type { ReportSettingsInput, SeverityColour, SeverityInput, StandardInput, TitleInput } from "./validation";

const MOD = "reports";

export const STARTING_TITLES = [
  "Loose wiring",
  "Non-compliant works",
  "No RCD protection",
  "Damaged cable",
  "Exposed live parts",
  "Missing labelling",
  "Incorrect cable size",
  "Unsecured cabling",
] as const;

export const STARTING_SEVERITIES: { name: string; colour: SeverityColour }[] = [
  { name: "Dangerous", colour: "RED" },
  { name: "High", colour: "AMBER" },
  { name: "Medium", colour: "YELLOW" },
  { name: "Low", colour: "BLUE" },
  { name: "Advisory", colour: "GREY" },
];

export const STARTING_STANDARDS: { title: string; code: string; version: string }[] = [
  { title: "Wiring Rules", code: "AS/NZS 3000", version: "2018" },
  { title: "Selection of cables", code: "AS/NZS 3008.1.1", version: "2017" },
  { title: "Electrical installations – Verification guidelines", code: "AS/NZS 3017", version: "2022" },
  { title: "Electrical installations – Construction and demolition sites", code: "AS/NZS 3012", version: "2019" },
  { title: "In-service safety inspection and testing of electrical equipment", code: "AS/NZS 3760", version: "2022" },
];

// ---------------------------------------------------------------- Titles

export interface TitleRow {
  id: string;
  name: string;
  hidden: boolean;
}

const titleSelect = { id: true, name: true, hiddenAt: true } as const;
const toTitle = ({ hiddenAt, ...title }: { id: string; name: string; hiddenAt: Date | null }): TitleRow => ({ ...title, hidden: !!hiddenAt });

async function startTitles(companyId: string) {
  if (await db.reportTitle.count({ where: { companyId } })) return;
  await db.reportTitle.createMany({ data: STARTING_TITLES.map((name, index) => ({ companyId, name, sortOrder: index })), skipDuplicates: true });
}

export async function listTitles(ctx: RequestContext, includeHidden = false): Promise<TitleRow[]> {
  const companyId = requireCompany(ctx);
  await startTitles(companyId);
  const rows = await db.reportTitle.findMany({ where: { companyId, ...(includeHidden ? {} : { hiddenAt: null }) }, select: titleSelect, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return rows.map(toTitle);
}

export async function saveTitle(ctx: RequestContext, id: string | null, input: TitleInput): Promise<TitleRow> {
  const companyId = requireCompany(ctx);
  await startTitles(companyId);
  return db.$transaction(async (tx) => {
    if (input.name) {
      const clash = await tx.reportTitle.findFirst({ where: { companyId, name: { equals: input.name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
      if (clash) throw conflict(`"${input.name}" is already on the list`);
    }
    if (id) {
      const before = await tx.reportTitle.findFirst({ where: { id, companyId }, select: { name: true, hiddenAt: true } });
      if (!before) throw notFound("Title not found");
      const row = await tx.reportTitle.update({
        where: { id },
        data: { ...(input.name ? { name: input.name } : {}), ...hiddenChange(input.hidden, before.hiddenAt) },
        select: titleSelect,
      });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ReportTitle", entityId: id, action: changeAction(input.hidden, before.hiddenAt), diff: { before: before.name, name: row.name } });
      return toTitle(row);
    }
    if (!input.name) throw badRequest("Give it a name");
    const row = await tx.reportTitle.create({ data: { companyId, name: input.name, sortOrder: await nextSortOrder(tx, "reportTitle", companyId) }, select: titleSelect });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ReportTitle", entityId: row.id, action: "created", diff: { name: row.name } });
    return toTitle(row);
  });
}

// ---------------------------------------------------------------- Severity tags

export interface SeverityRow {
  id: string;
  name: string;
  colour: SeverityColour;
  hidden: boolean;
}

const severitySelect = { id: true, name: true, colour: true, hiddenAt: true } as const;
const toSeverity = ({ hiddenAt, colour, ...severity }: { id: string; name: string; colour: string; hiddenAt: Date | null }): SeverityRow => ({
  ...severity,
  colour: colour as SeverityColour,
  hidden: !!hiddenAt,
});

async function startSeverities(companyId: string) {
  if (await db.reportSeverity.count({ where: { companyId } })) return;
  await db.reportSeverity.createMany({ data: STARTING_SEVERITIES.map((severity, index) => ({ companyId, ...severity, sortOrder: index })), skipDuplicates: true });
}

export async function listSeverities(ctx: RequestContext, includeHidden = false): Promise<SeverityRow[]> {
  const companyId = requireCompany(ctx);
  await startSeverities(companyId);
  const rows = await db.reportSeverity.findMany({ where: { companyId, ...(includeHidden ? {} : { hiddenAt: null }) }, select: severitySelect, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return rows.map(toSeverity);
}

export async function saveSeverity(ctx: RequestContext, id: string | null, input: SeverityInput): Promise<SeverityRow> {
  const companyId = requireCompany(ctx);
  await startSeverities(companyId);
  return db.$transaction(async (tx) => {
    if (input.name) {
      const clash = await tx.reportSeverity.findFirst({ where: { companyId, name: { equals: input.name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
      if (clash) throw conflict(`"${input.name}" is already a tag`);
    }
    if (id) {
      const before = await tx.reportSeverity.findFirst({ where: { id, companyId }, select: { name: true, colour: true, hiddenAt: true } });
      if (!before) throw notFound("Tag not found");
      const row = await tx.reportSeverity.update({
        where: { id },
        data: { ...(input.name ? { name: input.name } : {}), ...(input.colour ? { colour: input.colour } : {}), ...hiddenChange(input.hidden, before.hiddenAt) },
        select: severitySelect,
      });
      await audit(tx, {
        blockId: MOD,
        actorId: ctx.userId,
        companyId,
        entityType: "ReportSeverity",
        entityId: id,
        action: changeAction(input.hidden, before.hiddenAt),
        diff: { before: { name: before.name, colour: before.colour }, after: { name: row.name, colour: row.colour } },
      });
      return toSeverity(row);
    }
    if (!input.name) throw badRequest("Give it a name");
    const row = await tx.reportSeverity.create({
      data: { companyId, name: input.name, colour: input.colour ?? "GREY", sortOrder: await nextSortOrder(tx, "reportSeverity", companyId) },
      select: severitySelect,
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ReportSeverity", entityId: row.id, action: "created", diff: { name: row.name, colour: row.colour } });
    return toSeverity(row);
  });
}

// ---------------------------------------------------------------- Standards books

export interface StandardRow {
  id: string;
  title: string;
  code: string;
  version: string;
  /** "AS/NZS 3000:2018" */
  name: string;
  hidden: boolean;
  /** References on reports pointing at it. */
  useCount: number;
}

const standardSelect = { id: true, title: true, code: true, version: true, hiddenAt: true } as const;
type StandardRecord = { id: string; title: string; code: string; version: string; hiddenAt: Date | null };
const toStandard = ({ hiddenAt, ...standard }: StandardRecord, useCount = 0): StandardRow => ({
  ...standard,
  name: standardName(standard.code, standard.version),
  hidden: !!hiddenAt,
  useCount,
});

async function startStandards(companyId: string) {
  if (await db.reportStandard.count({ where: { companyId } })) return;
  await db.reportStandard.createMany({ data: STARTING_STANDARDS.map((standard, index) => ({ companyId, ...standard, sortOrder: index })), skipDuplicates: true });
}

async function useCounts(companyId: string, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const counts = await db.reportStandardRef.groupBy({ by: ["standardId"], where: { companyId, standardId: { in: ids } }, _count: { _all: true } });
  return new Map(counts.map((count) => [count.standardId!, count._count._all]));
}

export async function listStandards(ctx: RequestContext, includeHidden = false): Promise<StandardRow[]> {
  const companyId = requireCompany(ctx);
  await startStandards(companyId);
  const rows = await db.reportStandard.findMany({
    where: { companyId, ...(includeHidden ? {} : { hiddenAt: null }) },
    select: standardSelect,
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }, { version: "desc" }],
  });
  const counts = await useCounts(companyId, rows.map((row) => row.id));
  return rows.map((row) => toStandard(row, counts.get(row.id) ?? 0));
}

export async function saveStandard(ctx: RequestContext, id: string | null, input: StandardInput): Promise<StandardRow> {
  const companyId = requireCompany(ctx);
  await startStandards(companyId);
  // "AS/NZS 3000:2018" typed in the code box is split into code and version.
  const typed = input.code ? splitStandardName(input.code, input.version) : null;
  return db.$transaction(async (tx) => {
    const before = id ? await tx.reportStandard.findFirst({ where: { id, companyId }, select: standardSelect }) : null;
    if (id && !before) throw notFound("Standards book not found");
    const code = typed?.code ?? before?.code;
    const version = typed ? typed.version : input.version !== undefined ? input.version : (before?.version ?? "");
    if (!code) throw badRequest("Give it a code, e.g. AS/NZS 3000");
    const clash = await tx.reportStandard.findFirst({ where: { companyId, code: { equals: code, mode: "insensitive" }, version, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
    if (clash) throw conflict(`${standardName(code, version)} is already on the list`);
    if (before) {
      const row = await tx.reportStandard.update({
        where: { id: before.id },
        data: { code, version, ...(input.title !== undefined ? { title: input.title } : {}), ...hiddenChange(input.hidden, before.hiddenAt) },
        select: standardSelect,
      });
      await audit(tx, {
        blockId: MOD,
        actorId: ctx.userId,
        companyId,
        entityType: "ReportStandard",
        entityId: row.id,
        action: changeAction(input.hidden, before.hiddenAt),
        diff: { before: { title: before.title, name: standardName(before.code, before.version) }, after: { title: row.title, name: standardName(row.code, row.version) } },
      });
      return toStandard(row, (await useCounts(companyId, [row.id])).get(row.id) ?? 0);
    }
    const row = await tx.reportStandard.create({
      data: { companyId, title: input.title ?? "", code, version, sortOrder: await nextSortOrder(tx, "reportStandard", companyId) },
      select: standardSelect,
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ReportStandard", entityId: row.id, action: "created", diff: { title: row.title, name: standardName(row.code, row.version) } });
    return toStandard(row);
  });
}

// ---------------------------------------------------------------- Order

type ListTable = "reportTitle" | "reportSeverity" | "reportStandard";

/** Puts a list in the order given (Settings › Reports' up and down buttons). Ids not given keep their place after. */
export async function reorder(ctx: RequestContext, table: ListTable, ids: string[]): Promise<void> {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const list = tx[table] as unknown as {
      findMany: (args: object) => Promise<{ id: string }[]>;
      update: (args: object) => Promise<unknown>;
    };
    const existing = await list.findMany({ where: { companyId }, select: { id: true }, orderBy: [{ sortOrder: "asc" }] });
    const known = new Set(existing.map((row) => row.id));
    if (ids.some((id) => !known.has(id))) throw badRequest("The list has changed: reload and try again");
    const ordered = [...ids, ...existing.map((row) => row.id).filter((id) => !ids.includes(id))];
    for (const [position, id] of ordered.entries()) await list.update({ where: { id }, data: { sortOrder: position } });
    const entityType = table === "reportTitle" ? "ReportTitle" : table === "reportSeverity" ? "ReportSeverity" : "ReportStandard";
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType, entityId: companyId, action: "reordered", diff: { ids } });
  });
}

// ---------------------------------------------------------------- Settings

export interface ReportSettingsJson {
  addToChecklist: boolean;
}

export async function reportSettings(companyId: string): Promise<ReportSettingsJson> {
  const row = await db.reportSettings.findUnique({ where: { companyId } });
  return { addToChecklist: row?.addToChecklist ?? true };
}

export async function saveReportSettings(ctx: RequestContext, input: ReportSettingsInput): Promise<ReportSettingsJson> {
  const companyId = requireCompany(ctx);
  return db.$transaction(async (tx) => {
    const before = await tx.reportSettings.findUnique({ where: { companyId } });
    const row = await tx.reportSettings.upsert({ where: { companyId }, create: { companyId, ...input }, update: input });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "ReportSettings", entityId: companyId, action: "updated", diff: { before: { addToChecklist: before?.addToChecklist ?? true }, after: input } });
    return { addToChecklist: row.addToChecklist };
  });
}

// ---------------------------------------------------------------- helpers

function hiddenChange(hidden: boolean | undefined, hiddenAt: Date | null) {
  return hidden === undefined ? {} : { hiddenAt: hidden ? (hiddenAt ?? new Date()) : null };
}

function changeAction(hidden: boolean | undefined, hiddenAt: Date | null) {
  return hidden === true && !hiddenAt ? "hidden" : hidden === false && hiddenAt ? "shown" : "updated";
}

async function nextSortOrder(tx: Tx, table: ListTable, companyId: string): Promise<number> {
  const list = tx[table] as unknown as { aggregate: (args: object) => Promise<{ _max: { sortOrder: number | null } }> };
  const last = await list.aggregate({ where: { companyId }, _max: { sortOrder: true } });
  return (last._max.sortOrder ?? -1) + 1;
}

// ---------------------------------------------------------------- moving books to the Standards Block

/**
 * Settings › Reports' Standards books not yet moved into the Standards
 * Block, by business (docs/standards-block.md "Reports"). The app's start-up
 * hands them over and calls markBooksMoved with the new book ids.
 */
export async function booksToMove(): Promise<Map<string, { key: string; title: string; code: string; version: string; createdById: string }[]>> {
  const rows = await db.reportStandard.findMany({ where: { sourceReference: null, hiddenAt: null }, orderBy: { sortOrder: "asc" } });
  const byCompany = new Map<string, { key: string; title: string; code: string; version: string; createdById: string }[]>();
  if (!rows.length) return byCompany;
  // Whoever set up the business stands in as who added it (the old rows didn't keep that).
  const admins = await db.membership.findMany({ where: { companyId: { in: [...new Set(rows.map((row) => row.companyId))] }, status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { companyId: true, userId: true } });
  for (const row of rows) {
    const createdById = admins.find((member) => member.companyId === row.companyId)?.userId;
    if (!createdById) continue;
    const list = byCompany.get(row.companyId) ?? [];
    list.push({ key: row.id, title: row.title, code: row.code, version: row.version, createdById });
    byCompany.set(row.companyId, list);
  }
  return byCompany;
}

/** Links each moved book to its new home, so it isn't moved again. */
export async function markBooksMoved(moved: Map<string, string>, blockId: string) {
  for (const [reportStandardId, bookId] of moved) {
    await db.reportStandard.update({ where: { id: reportStandardId }, data: { sourceBlockId: blockId, sourceReference: bookId } });
  }
}
