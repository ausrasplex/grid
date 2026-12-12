// Standards (docs/standards-block.md): books (my own and the business's),
// their clause index, Standards Notes linked to clauses, and the edition of
// each Standard a job is built to.
//
// Who sees a book: its owner; the business's team for a business book; and
// the team of a business the owner has shared their own book with, while the
// owner is still an active member there. Only the owner changes their own
// book; Owners and Foremen (standards.books.manage) change the business's.

import { app, badRequest, can, conflict, forbidden, notFound, requireCompany, type RequestContext, type StandardClause, type StandardUse } from "@grid/core";
import { audit, db } from "@grid/db";
import { getProject } from "@grid/block-projects";
import {
  amendmentsOf,
  clauseLabel,
  clauseSortKey,
  codeKey,
  editionRank,
  splitClause,
  splitStandardName,
  standardName,
  type Amendment,
  type ClauseKind,
} from "./clause-text";
import type { BookInput, ClauseInput, NoteInput } from "./validation";

const MOD = "standards";

// ---------------------------------------------------------------- shapes

export interface BookJson {
  id: string;
  name: string;
  title: string;
  code: string;
  version: string;
  amendments: Amendment[];
  whereMyCopyIs: string | null;
  /** "mine": my own book; "shared": someone else's, shared with this business; "business": the business's. */
  owner: "mine" | "shared" | "business";
  ownerName: string | null;
  /** My own book shared with the business I'm in now. */
  sharedHere: boolean;
  current: boolean;
  supersededBy: { id: string; name: string } | null;
  clauseCount: number;
  canEdit: boolean;
  /** An unlocked PDF on the book (Part 2): READING, READY, LOCKED, NO_TEXT or FAILED; null without one. */
  pdfStatus: string | null;
  pdfPageCount: number | null;
  updatedAt: string;
}

export interface ClauseJson {
  id: string;
  kind: ClauseKind;
  number: string;
  heading: string;
  label: string;
  page: string | null;
  /** Its page in the book's unlocked PDF in Grid. */
  pdfPage: number | null;
  changedIn: string | null;
  noteCount: number;
}

export interface NoteLinkJson {
  id: string;
  clauseId: string | null;
  bookId: string | null;
  /** False when the book isn't one you can open any more (not shared, or gone): the copied details still show. */
  canOpen: boolean;
  bookTitle: string;
  code: string;
  version: string;
  name: string;
  kind: ClauseKind;
  number: string;
  heading: string;
  label: string;
  /** The same clause in the newer edition, when this link's book is superseded and the new one has it. */
  newEdition: { bookId: string; bookName: string; clauseId: string | null; label: string | null } | null;
}

export interface NoteJson {
  id: string;
  scope: "mine" | "business";
  title: string;
  body: string;
  createdByName: string;
  updatedAt: string;
  canEdit: boolean;
  links: NoteLinkJson[];
}

// ---------------------------------------------------------------- who sees what

/** People active in the business now: their own books shared here count only while they are. */
async function activeMemberIds(companyId: string | null): Promise<string[]> {
  if (!companyId) return [];
  const rows = await db.membership.findMany({ where: { companyId, status: "ACTIVE" }, select: { userId: true } });
  return rows.map((row) => row.userId);
}

/** The books this person can see here. */
async function visibleWhere(ctx: RequestContext) {
  const members = await activeMemberIds(ctx.companyId);
  const anyOf: object[] = [{ ownerId: ctx.userId }];
  if (ctx.companyId && can(ctx, "standards.view")) {
    anyOf.push({ companyId: ctx.companyId });
    anyOf.push({ ownerId: { in: members.filter((id) => id !== ctx.userId) }, shares: { some: { companyId: ctx.companyId } } });
  }
  return { OR: anyOf };
}

/** The ids of every book this person can see here (search). */
export async function visibleBookIds(ctx: RequestContext): Promise<string[]> {
  return (await db.standardsBook.findMany({ where: await visibleWhere(ctx), select: { id: true } })).map((book) => book.id);
}

type BookRow = NonNullable<Awaited<ReturnType<typeof db.standardsBook.findFirst>>>;

function canEditBook(ctx: RequestContext, book: Pick<BookRow, "ownerId" | "companyId">): boolean {
  if (book.ownerId) return book.ownerId === ctx.userId;
  return !!ctx.companyId && book.companyId === ctx.companyId && can(ctx, "standards.books.manage");
}

export async function visibleBookFor(ctx: RequestContext, bookId: string) {
  const book = await db.standardsBook.findFirst({ where: { AND: [{ id: bookId }, await visibleWhere(ctx)] } });
  if (!book) throw notFound("That Standards book isn't one you can see");
  return book;
}

export async function editableBookFor(ctx: RequestContext, bookId: string) {
  const book = await visibleBookFor(ctx, bookId);
  if (!canEditBook(ctx, book)) throw forbidden(book.ownerId ? "Only its owner can change their own book" : "You can't change the business's Standards books");
  return book;
}

const auditCompany = (ctx: RequestContext, book: { ownerId: string | null; companyId: string | null }) => (book.ownerId ? undefined : (book.companyId ?? undefined));

// ---------------------------------------------------------------- books

export async function listBooks(ctx: RequestContext): Promise<BookJson[]> {
  const books = await db.standardsBook.findMany({
    where: await visibleWhere(ctx),
    include: { _count: { select: { clauses: true } }, supersededBy: { select: { id: true, code: true, version: true } }, shares: { select: { companyId: true } } },
    orderBy: [{ code: "asc" }, { version: "desc" }],
  });
  const ownerIds = [...new Set(books.map((book) => book.ownerId).filter((id): id is string => !!id && id !== ctx.userId))];
  const owners = await db.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } });
  const ownerName = new Map(owners.map((owner) => [owner.id, owner.name]));
  return books.map((book) => ({
    id: book.id,
    name: standardName(book.code, book.version),
    title: book.title,
    code: book.code,
    version: book.version,
    amendments: amendmentsOf(book.amendments),
    whereMyCopyIs: book.ownerId === ctx.userId || !book.ownerId ? book.whereMyCopyIs : null,
    owner: book.ownerId === ctx.userId ? "mine" : book.ownerId ? "shared" : "business",
    ownerName: book.ownerId && book.ownerId !== ctx.userId ? (ownerName.get(book.ownerId) ?? null) : null,
    sharedHere: !!ctx.companyId && book.shares.some((share) => share.companyId === ctx.companyId),
    current: !book.supersededById,
    supersededBy: book.supersededBy ? { id: book.supersededBy.id, name: standardName(book.supersededBy.code, book.supersededBy.version) } : null,
    clauseCount: book._count.clauses,
    canEdit: canEditBook(ctx, book),
    pdfStatus: book.pdfFileId ? (book.pdfStatus ?? "READING") : null,
    pdfPageCount: book.pdfPageCount,
    updatedAt: book.updatedAt.toISOString(),
  }));
}

export async function getBook(ctx: RequestContext, bookId: string) {
  await visibleBookFor(ctx, bookId);
  const books = await listBooks(ctx);
  const book = books.find((entry) => entry.id === bookId)!;
  const clauses = await db.standardsClause.findMany({ where: { bookId }, orderBy: { sortKey: "asc" }, include: { _count: { select: { noteLinks: true } } } });
  // Other editions of the same Standard you can see, for "Superseded by" and "Replaces".
  const editions = books.filter((entry) => entry.id !== bookId && codeKey(entry.code) === codeKey(book.code));
  return {
    book,
    clauses: clauses.map(clauseJson),
    editions,
    supersedes: books.filter((entry) => entry.supersededBy?.id === bookId),
  };
}

const clauseJson = (clause: { id: string; kind: ClauseKind; number: string; heading: string; page: string | null; pdfPage: number | null; changedIn: string | null; _count?: { noteLinks: number } }): ClauseJson => ({
  id: clause.id,
  kind: clause.kind,
  number: clause.number,
  heading: clause.heading,
  label: clauseLabel(clause.kind, clause.number),
  page: clause.page,
  pdfPage: clause.pdfPage,
  changedIn: clause.changedIn,
  noteCount: clause._count?.noteLinks ?? 0,
});

export async function saveBook(ctx: RequestContext, bookId: string | null, input: BookInput): Promise<{ id: string }> {
  const { code, version } = splitStandardName(input.code, input.version);
  if (!code) throw badRequest("Type the Standard's code, e.g. AS/NZS 3000");
  const amendments = input.amendments.map((amendment) => ({ number: amendment.number, year: amendment.year, note: amendment.note }));
  let ownership: { companyId: string | null; ownerId: string | null };
  if (bookId) {
    const before = await editableBookFor(ctx, bookId);
    ownership = { companyId: before.companyId, ownerId: before.ownerId };
  } else if (input.owner === "business") {
    const companyId = requireCompany(ctx);
    if (!can(ctx, "standards.books.manage")) throw forbidden("You can't add books for the business. Add it as your own book instead.");
    ownership = { companyId, ownerId: null };
  } else {
    ownership = { companyId: null, ownerId: ctx.userId };
  }
  // The same edition twice in one place is a mistake.
  const twin = await db.standardsBook.findFirst({
    where: { id: bookId ? { not: bookId } : undefined, ...ownership, code: { equals: code, mode: "insensitive" }, version: { equals: version, mode: "insensitive" } },
    select: { id: true },
  });
  if (twin) throw conflict(`${standardName(code, version)} is already there`);
  const replaces = input.supersedesId ? await editableBookFor(ctx, input.supersedesId) : null;
  if (replaces && codeKey(replaces.code) !== codeKey(code)) throw badRequest("A book can only replace an older edition of the same Standard");

  return db.$transaction(async (tx) => {
    const data = { title: input.title, code, version, amendments, whereMyCopyIs: input.whereMyCopyIs };
    const saved = bookId ? await tx.standardsBook.update({ where: { id: bookId }, data }) : await tx.standardsBook.create({ data: { ...data, ...ownership, createdById: ctx.userId } });
    if (replaces && replaces.id !== saved.id) await tx.standardsBook.update({ where: { id: replaces.id }, data: { supersededById: saved.id } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId: auditCompany(ctx, saved),
      entityType: "StandardsBook",
      entityId: saved.id,
      action: bookId ? "updated" : "added",
      diff: { name: standardName(code, version), title: input.title, own: !!saved.ownerId, amendments: amendments.length, replaces: replaces ? standardName(replaces.code, replaces.version) : undefined },
    });
    return { id: saved.id };
  });
}

/** Marks a book Superseded by a newer edition of the same Standard, or Current again (null). */
export async function setSuperseded(ctx: RequestContext, bookId: string, supersededById: string | null) {
  const book = await editableBookFor(ctx, bookId);
  let newer: BookRow | null = null;
  if (supersededById) {
    if (supersededById === bookId) throw badRequest("A book can't replace itself");
    newer = await visibleBookFor(ctx, supersededById);
    if (codeKey(newer.code) !== codeKey(book.code)) throw badRequest("Pick a newer edition of the same Standard");
    if (newer.supersededById === bookId) throw badRequest(`${standardName(newer.code, newer.version)} is already marked as replaced by this one`);
  }
  await db.$transaction(async (tx) => {
    await tx.standardsBook.update({ where: { id: bookId }, data: { supersededById } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId: auditCompany(ctx, book),
      entityType: "StandardsBook",
      entityId: bookId,
      action: supersededById ? "superseded" : "made_current",
      diff: { name: standardName(book.code, book.version), by: newer ? standardName(newer.code, newer.version) : undefined },
    });
  });
  return { id: bookId };
}

/** My own book: shared with the business I'm in now, or not. */
export async function setShared(ctx: RequestContext, bookId: string, shared: boolean) {
  const companyId = requireCompany(ctx);
  const book = await visibleBookFor(ctx, bookId);
  if (book.ownerId !== ctx.userId) throw forbidden("Only your own books can be shared");
  await db.$transaction(async (tx) => {
    if (shared) await tx.standardsBookShare.upsert({ where: { bookId_companyId: { bookId, companyId } }, create: { bookId, companyId, sharedById: ctx.userId }, update: {} });
    else await tx.standardsBookShare.deleteMany({ where: { bookId, companyId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "StandardsBook", entityId: bookId, action: shared ? "shared" : "unshared", diff: { name: standardName(book.code, book.version) } });
  });
  return { id: bookId, shared };
}

/** Removes a book and its clause index. Notes keep their copied details; job editions keep theirs. */
export async function deleteBook(ctx: RequestContext, bookId: string) {
  const book = await editableBookFor(ctx, bookId);
  await db.$transaction(async (tx) => {
    await tx.standardsNoteLink.updateMany({ where: { bookId }, data: { bookId: null } });
    await tx.standardsJobEdition.updateMany({ where: { bookId }, data: { bookId: null } });
    if (book.pdfFileId) await tx.storedFile.update({ where: { id: book.pdfFileId }, data: { deletedAt: new Date() } });
    await tx.standardsBook.delete({ where: { id: bookId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: auditCompany(ctx, book), entityType: "StandardsBook", entityId: bookId, action: "deleted", diff: { name: standardName(book.code, book.version) } });
  });
  await (await import("./pdfs")).dropCache(bookId);
  return { id: bookId };
}

// ---------------------------------------------------------------- clauses

function clauseParts(input: ClauseInput): { kind: ClauseKind; number: string; heading: string } {
  if (input.typed && !input.number) {
    const split = splitClause(input.typed);
    const kind = input.kind && input.kind !== "CLAUSE" && split.kind === "CLAUSE" ? input.kind : split.kind;
    if (!split.number) throw badRequest("Start with the number, e.g. 3.7.2 Protection against overload");
    return { kind, number: split.number, heading: input.heading || split.heading };
  }
  return { kind: input.kind ?? "CLAUSE", number: input.number ?? "", heading: input.heading ?? "" };
}

export async function addClause(ctx: RequestContext, bookId: string, input: ClauseInput): Promise<ClauseJson> {
  const book = await editableBookFor(ctx, bookId);
  const parts = clauseParts(input);
  const name = standardName(book.code, book.version);
  const twin = await db.standardsClause.findFirst({ where: { bookId, kind: parts.kind, number: parts.number } });
  if (twin) throw conflict(`${clauseLabel(parts.kind, parts.number)} is already in ${name}`);
  return db.$transaction(async (tx) => {
    const clause = await tx.standardsClause.create({
      data: { bookId, ...parts, page: input.page, changedIn: input.changedIn, sortKey: clauseSortKey(parts.kind, parts.number), createdById: ctx.userId },
    });
    await tx.standardsBook.update({ where: { id: bookId }, data: { updatedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: auditCompany(ctx, book), entityType: "StandardsClause", entityId: clause.id, action: "added", diff: { book: name, clause: clauseLabel(parts.kind, parts.number), heading: parts.heading } });
    return clauseJson(clause);
  });
}

export async function updateClause(ctx: RequestContext, clauseId: string, input: ClauseInput): Promise<ClauseJson> {
  const clause = await db.standardsClause.findUnique({ where: { id: clauseId } });
  if (!clause) throw notFound("That clause isn't there any more");
  const book = await editableBookFor(ctx, clause.bookId);
  const parts = clauseParts(input);
  const twin = await db.standardsClause.findFirst({ where: { bookId: book.id, kind: parts.kind, number: parts.number, id: { not: clauseId } } });
  if (twin) throw conflict(`${clauseLabel(parts.kind, parts.number)} is already in ${standardName(book.code, book.version)}`);
  return db.$transaction(async (tx) => {
    const saved = await tx.standardsClause.update({
      where: { id: clauseId },
      data: { ...parts, page: input.page, changedIn: input.changedIn, ...(input.pdfPage !== undefined ? { pdfPage: input.pdfPage } : {}), sortKey: clauseSortKey(parts.kind, parts.number) },
      include: { _count: { select: { noteLinks: true } } },
    });
    // Notes linked to it keep a copy: bring the copy up to date while the book is still here.
    await tx.standardsNoteLink.updateMany({ where: { clauseId }, data: { kind: parts.kind, number: parts.number, heading: parts.heading } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId: auditCompany(ctx, book),
      entityType: "StandardsClause",
      entityId: clauseId,
      action: "updated",
      diff: { book: standardName(book.code, book.version), before: `${clauseLabel(clause.kind, clause.number)} ${clause.heading}`.trim(), after: `${clauseLabel(parts.kind, parts.number)} ${parts.heading}`.trim() },
    });
    return clauseJson(saved);
  });
}

export async function deleteClause(ctx: RequestContext, clauseId: string) {
  const clause = await db.standardsClause.findUnique({ where: { id: clauseId } });
  if (!clause) throw notFound("That clause isn't there any more");
  const book = await editableBookFor(ctx, clause.bookId);
  await db.$transaction(async (tx) => {
    // Links to it stay on their Notes with the copied details.
    await tx.standardsNoteLink.updateMany({ where: { clauseId }, data: { bookId: null } });
    await tx.standardsClause.delete({ where: { id: clauseId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: auditCompany(ctx, book), entityType: "StandardsClause", entityId: clauseId, action: "deleted", diff: { book: standardName(book.code, book.version), clause: clauseLabel(clause.kind, clause.number) } });
  });
  return { id: clauseId };
}

/** One clause with its book, the Notes linked to it you can see, and the same number in other editions. */
export async function getClause(ctx: RequestContext, clauseId: string) {
  const clause = await db.standardsClause.findUnique({ where: { id: clauseId }, include: { _count: { select: { noteLinks: true } } } });
  if (!clause) throw notFound("That clause isn't there any more");
  await visibleBookFor(ctx, clause.bookId);
  const books = await listBooks(ctx);
  const book = books.find((entry) => entry.id === clause.bookId)!;
  const notes = await db.standardsNote.findMany({ where: { AND: [noteVisibleWhere(ctx), { links: { some: { clauseId } } }] }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, companyId: true } });
  const otherBooks = books.filter((entry) => entry.id !== book.id && codeKey(entry.code) === codeKey(book.code));
  const sameNumber = await db.standardsClause.findMany({ where: { bookId: { in: otherBooks.map((entry) => entry.id) }, kind: clause.kind, number: clause.number } });
  return {
    clause: clauseJson(clause),
    book,
    usedOn: await clauseUsedOn(ctx, clauseId),
    notes: notes.map((note) => ({ id: note.id, title: note.title, scope: note.companyId ? ("business" as const) : ("mine" as const) })),
    otherEditions: otherBooks.map((entry) => ({ book: entry, clause: sameNumber.find((candidate) => candidate.bookId === entry.id) ?? null })).map(({ book: other, clause: found }) => ({ bookId: other.id, bookName: other.name, current: other.current, clauseId: found?.id ?? null, heading: found?.heading ?? null })),
  };
}

// Where this clause is used (docs/standards-block.md "Used on"): every
// switched-on Block that answers the core standardsUsedOn hook lists its
// active things (open quotes, unpaid invoices, saved Kits, unticked
// checklist items, reports on active jobs) on jobs this person can see.
const USED_ON_ORDER = ["Reports", "Quotes and invoices", "Kits", "Checklists"];

export async function clauseUsedOn(ctx: RequestContext, clauseId: string): Promise<{ group: string; uses: StandardUse[] }[]> {
  if (!ctx.companyId) return [];
  const uses: StandardUse[] = [];
  for (const block of app().registry.blocks) {
    if (!block.standardsUsedOn || !ctx.enabledBlocks.has(block.id)) continue;
    const usedOn = await block.standardsUsedOn();
    uses.push(...(await usedOn(ctx, MOD, [clauseId])));
  }
  const groups = [...new Set(uses.map((use) => use.group))].sort((first, second) => {
    const firstIndex = USED_ON_ORDER.indexOf(first);
    const secondIndex = USED_ON_ORDER.indexOf(second);
    return (firstIndex < 0 ? 99 : firstIndex) - (secondIndex < 0 ? 99 : secondIndex);
  });
  return groups.map((group) => ({ group, uses: uses.filter((use) => use.group === group) }));
}

// ---------------------------------------------------------------- Standards Notes

function noteVisibleWhere(ctx: RequestContext) {
  const anyOf: object[] = [{ ownerId: ctx.userId }];
  if (ctx.companyId && can(ctx, "standards.view")) anyOf.push({ companyId: ctx.companyId });
  return { OR: anyOf };
}

const canEditNote = (ctx: RequestContext, note: { ownerId: string | null; companyId: string | null }) =>
  note.ownerId ? note.ownerId === ctx.userId : !!ctx.companyId && note.companyId === ctx.companyId && can(ctx, "standards.notes.share");

async function visibleNote(ctx: RequestContext, noteId: string) {
  const note = await db.standardsNote.findFirst({ where: { AND: [{ id: noteId }, noteVisibleWhere(ctx)] } });
  if (!note) throw notFound("That Note isn't one you can see");
  return note;
}

async function editableNote(ctx: RequestContext, noteId: string) {
  const note = await visibleNote(ctx, noteId);
  if (!canEditNote(ctx, note)) throw forbidden(note.ownerId ? "Only its owner can change their own Note" : "You can't change the business's Notes");
  return note;
}

export async function listNotes(ctx: RequestContext) {
  const notes = await db.standardsNote.findMany({ where: noteVisibleWhere(ctx), orderBy: { updatedAt: "desc" }, include: { links: { orderBy: { position: "asc" } } } });
  return notes.map((note) => ({
    id: note.id,
    scope: note.companyId ? ("business" as const) : ("mine" as const),
    title: note.title,
    body: note.body,
    updatedAt: note.updatedAt.toISOString(),
    clauses: note.links.map((link) => `${standardName(link.code, link.version)} ${clauseLabel(link.kind, link.number)}`),
  }));
}

export async function getNote(ctx: RequestContext, noteId: string): Promise<NoteJson> {
  const note = await visibleNote(ctx, noteId);
  const links = await db.standardsNoteLink.findMany({ where: { noteId }, orderBy: { position: "asc" } });
  const visible = await db.standardsBook.findMany({ where: await visibleWhere(ctx), select: { id: true, code: true, version: true, supersededById: true } });
  const visibleById = new Map(visible.map((book) => [book.id, book]));
  // A superseded book's newer edition, and the clause with the same number there.
  const newerIds = [...new Set(links.map((link) => (link.bookId ? visibleById.get(link.bookId)?.supersededById : null)).filter((id): id is string => !!id && visibleById.has(id)))];
  const newerClauses = await db.standardsClause.findMany({ where: { bookId: { in: newerIds } } });
  const linkedClauseIds = new Set(links.map((link) => link.clauseId));
  return {
    id: note.id,
    scope: note.companyId ? "business" : "mine",
    title: note.title,
    body: note.body,
    createdByName: note.createdByName,
    updatedAt: note.updatedAt.toISOString(),
    canEdit: canEditNote(ctx, note),
    links: links.map((link) => {
      const book = link.bookId ? visibleById.get(link.bookId) : undefined;
      const newer = book?.supersededById ? visibleById.get(book.supersededById) : undefined;
      const newerClause = newer ? newerClauses.find((clause) => clause.bookId === newer.id && clause.kind === link.kind && clause.number === link.number) : undefined;
      // Already linked to the new edition's clause: nothing to offer.
      const offer = newer && !(newerClause && linkedClauseIds.has(newerClause.id)) && !links.some((other) => other.bookId === newer.id);
      return {
        id: link.id,
        clauseId: link.clauseId,
        bookId: link.bookId,
        canOpen: !!book && !!link.clauseId,
        bookTitle: link.bookTitle,
        code: link.code,
        version: link.version,
        name: standardName(link.code, link.version),
        kind: link.kind,
        number: link.number,
        heading: link.heading,
        label: clauseLabel(link.kind, link.number),
        newEdition: offer && newer ? { bookId: newer.id, bookName: standardName(newer.code, newer.version), clauseId: newerClause?.id ?? null, label: newerClause ? clauseLabel(newerClause.kind, newerClause.number) : null } : null,
      };
    }),
  };
}

export async function saveNote(ctx: RequestContext, noteId: string | null, input: NoteInput): Promise<{ id: string }> {
  let ownership: { companyId: string | null; ownerId: string | null };
  if (noteId) {
    const before = await editableNote(ctx, noteId);
    ownership = { companyId: before.companyId, ownerId: before.ownerId };
  } else if (input.scope === "business") {
    const companyId = requireCompany(ctx);
    if (!can(ctx, "standards.notes.share")) throw forbidden("You can't add Notes for the business. Keep it as your own.");
    ownership = { companyId, ownerId: null };
  } else {
    ownership = { companyId: null, ownerId: ctx.userId };
  }
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
  return db.$transaction(async (tx) => {
    const saved = noteId
      ? await tx.standardsNote.update({ where: { id: noteId }, data: { title: input.title, body: input.body } })
      : await tx.standardsNote.create({ data: { ...ownership, title: input.title, body: input.body, createdById: ctx.userId, createdByName: me?.name ?? "" } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: ownership.companyId ?? undefined, entityType: "StandardsNote", entityId: saved.id, action: noteId ? "updated" : "added", diff: { title: input.title } });
    return { id: saved.id };
  });
}

export async function deleteNote(ctx: RequestContext, noteId: string) {
  const note = await editableNote(ctx, noteId);
  await db.$transaction(async (tx) => {
    await tx.standardsNote.delete({ where: { id: noteId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: note.companyId ?? undefined, entityType: "StandardsNote", entityId: noteId, action: "deleted", diff: { title: note.title } });
  });
  return { id: noteId };
}

/** Links a clause to a Note, keeping a copy of the clause's and book's details on the link. */
export async function linkClause(ctx: RequestContext, noteId: string, clauseId: string) {
  const note = await editableNote(ctx, noteId);
  const clause = await db.standardsClause.findUnique({ where: { id: clauseId } });
  if (!clause) throw notFound("That clause isn't there any more");
  const book = await visibleBookFor(ctx, clause.bookId);
  // My own Note can link to any book I see; a business Note only to books the business sees (not my unshared ones).
  if (note.companyId && book.ownerId && !(await db.standardsBookShare.findFirst({ where: { bookId: book.id, companyId: note.companyId } }))) {
    throw badRequest("Share the book with the business first, so the team can use this link");
  }
  if (await db.standardsNoteLink.findFirst({ where: { noteId, clauseId } })) throw conflict("That clause is already on the Note");
  const last = await db.standardsNoteLink.aggregate({ where: { noteId }, _max: { position: true } });
  await db.$transaction(async (tx) => {
    await tx.standardsNoteLink.create({
      data: { noteId, clauseId, bookId: book.id, bookTitle: book.title, code: book.code, version: book.version, kind: clause.kind, number: clause.number, heading: clause.heading, position: (last._max.position ?? -1) + 1 },
    });
    await tx.standardsNote.update({ where: { id: noteId }, data: { updatedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: note.companyId ?? undefined, entityType: "StandardsNote", entityId: noteId, action: "clause_linked", diff: { title: note.title, clause: `${standardName(book.code, book.version)} ${clauseLabel(clause.kind, clause.number)}` } });
  });
  return getNote(ctx, noteId);
}

export async function unlinkClause(ctx: RequestContext, noteId: string, linkId: string) {
  const note = await editableNote(ctx, noteId);
  const link = await db.standardsNoteLink.findFirst({ where: { id: linkId, noteId } });
  if (!link) throw notFound("That link isn't on the Note any more");
  await db.$transaction(async (tx) => {
    await tx.standardsNoteLink.delete({ where: { id: linkId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: note.companyId ?? undefined, entityType: "StandardsNote", entityId: noteId, action: "clause_unlinked", diff: { title: note.title, clause: `${standardName(link.code, link.version)} ${clauseLabel(link.kind, link.number)}` } });
  });
  return getNote(ctx, noteId);
}

// ---------------------------------------------------------------- a job's editions

export interface JobEditionJson {
  code: string;
  /** The book picked, when you can still see it. */
  bookId: string | null;
  name: string;
  bookTitle: string;
  /** The book is gone or not shared any more: only the copied details are left. */
  missing: boolean;
}

/** The edition of each Standard the job is built to, and the choices for each code you can see. */
export async function jobEditions(ctx: RequestContext, projectId: string) {
  const companyId = requireCompany(ctx);
  await getProject(ctx, projectId);
  const [rows, books] = await Promise.all([db.standardsJobEdition.findMany({ where: { companyId, projectId }, orderBy: { code: "asc" } }), listBooks(ctx)]);
  const visibleIds = new Set(books.map((book) => book.id));
  const codes = new Map<string, { code: string; books: BookJson[] }>();
  for (const book of books) {
    const key = codeKey(book.code);
    const entry = codes.get(key) ?? { code: book.code, books: [] };
    entry.books.push(book);
    codes.set(key, entry);
  }
  return {
    editions: rows.map((row): JobEditionJson => ({
      code: row.code,
      bookId: row.bookId && visibleIds.has(row.bookId) ? row.bookId : null,
      name: standardName(row.code, row.version),
      bookTitle: row.bookTitle,
      missing: !row.bookId || !visibleIds.has(row.bookId),
    })),
    // Only Standards with more than one edition need choosing; one edition is used anyway.
    choices: [...codes.values()].map((entry) => ({ code: entry.code, books: entry.books.map((book) => ({ id: book.id, name: book.name, title: book.title, current: book.current })) })),
  };
}

/** Sets (bookId) or clears (null) the edition of one Standard on a job. */
export async function setJobEdition(ctx: RequestContext, projectId: string, code: string, bookId: string | null) {
  const companyId = requireCompany(ctx);
  if (!can(ctx, "projects.edit")) throw forbidden("You can't change this job's details");
  const job = await getProject(ctx, projectId);
  if (job.archivedAt) throw badRequest("This job is archived: restore it to change it");
  const key = codeKey(code);
  const existing = (await db.standardsJobEdition.findMany({ where: { companyId, projectId } })).find((row) => codeKey(row.code) === key);
  const book = bookId ? await visibleBookFor(ctx, bookId) : null;
  if (book && codeKey(book.code) !== key) throw badRequest("That book is a different Standard");
  await db.$transaction(async (tx) => {
    if (!book) {
      if (existing) await tx.standardsJobEdition.delete({ where: { id: existing.id } });
    } else if (existing) {
      await tx.standardsJobEdition.update({ where: { id: existing.id }, data: { bookId: book.id, bookTitle: book.title, version: book.version, setById: ctx.userId } });
    } else {
      await tx.standardsJobEdition.create({ data: { companyId, projectId, code: book.code, bookId: book.id, bookTitle: book.title, version: book.version, setById: ctx.userId } });
    }
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId,
      entityType: "StandardsJobEdition",
      entityId: projectId,
      action: book ? "edition_set" : "edition_cleared",
      diff: { job: job.name, code, before: existing ? standardName(existing.code, existing.version) : undefined, after: book ? standardName(book.code, book.version) : undefined },
    });
  });
  return jobEditions(ctx, projectId);
}

// ---------------------------------------------------------------- search (Part 1: numbers and headings)

/**
 * Clauses matching what's typed: a clause number ("3.7.2", "Table 3.1")
 * starts the match; words look in headings, book titles and codes. From a
 * job, its editions first, then Current ones, then superseded.
 * Full-text search and the PDFs come in Part 3.
 */
export async function searchClauses(ctx: RequestContext, text: string, options: { projectId?: string | null; limit?: number } = {}) {
  const words = text.trim().replace(/\s+/g, " ");
  if (!words) return [];
  const books = await db.standardsBook.findMany({ where: await visibleWhere(ctx), select: { id: true, code: true, version: true, title: true, supersededById: true } });
  if (!books.length) return [];
  const jobEditionMap = new Map<string, string>();
  if (options.projectId && ctx.companyId) {
    const rows = await db.standardsJobEdition.findMany({ where: { companyId: ctx.companyId, projectId: options.projectId } });
    for (const row of rows) if (row.bookId) jobEditionMap.set(codeKey(row.code), row.bookId);
  }
  const bookById = new Map(books.map((book) => [book.id, book]));
  const typed = splitClause(words);
  const numberLike = /^\d|^[A-Z](\.|\d|$)/.test(typed.number) && typed.number.length > 0 && !typed.heading;
  const conditions: object[] = [];
  if (numberLike) conditions.push({ number: { startsWith: typed.number, mode: "insensitive" } });
  const wordList = words.split(" ").filter((word) => word.length > 1);
  if (wordList.length) conditions.push({ AND: wordList.map((word) => ({ OR: [{ heading: { contains: word, mode: "insensitive" } }, { number: { startsWith: word, mode: "insensitive" } }] })) });
  // "3000 3.7.2": a code word narrows the books.
  const bookWords = wordList.filter((word) => books.some((book) => book.code.toLowerCase().includes(word.toLowerCase()) || book.title.toLowerCase().includes(word.toLowerCase())));
  const narrowed = bookWords.length ? books.filter((book) => bookWords.every((word) => `${book.code} ${book.title}`.toLowerCase().includes(word.toLowerCase()))) : [];
  if (narrowed.length) {
    const rest = wordList.filter((word) => !bookWords.includes(word));
    conditions.push({
      bookId: { in: narrowed.map((book) => book.id) },
      AND: rest.map((word) => ({ OR: [{ heading: { contains: word, mode: "insensitive" } }, { number: { startsWith: word, mode: "insensitive" } }] })),
    });
  }
  const clauses = await db.standardsClause.findMany({ where: { bookId: { in: books.map((book) => book.id) }, OR: conditions }, take: 200 });
  const exact = (clause: { number: string; kind: ClauseKind }) => (numberLike && clause.number.toLowerCase() === typed.number.toLowerCase() && (typed.kind === "CLAUSE" || clause.kind === typed.kind) ? 0 : 1);
  return clauses
    .map((clause) => ({ clause, book: bookById.get(clause.bookId)! }))
    .sort(
      (first, second) =>
        exact(first.clause) - exact(second.clause) ||
        editionRank(first.book, jobEditionMap) - editionRank(second.book, jobEditionMap) ||
        first.book.code.localeCompare(second.book.code) ||
        first.clause.sortKey.localeCompare(second.clause.sortKey),
    )
    .slice(0, options.limit ?? 30)
    .map(({ clause, book }) => ({
      clauseId: clause.id,
      bookId: book.id,
      bookTitle: book.title,
      code: book.code,
      version: book.version,
      name: standardName(book.code, book.version),
      kind: clause.kind,
      number: clause.number,
      heading: clause.heading,
      label: clauseLabel(clause.kind, clause.number),
      page: clause.page,
      jobEdition: editionRank(book, jobEditionMap) === 0,
      superseded: !!book.supersededById,
    }));
}

/** The core standardsLookup hook: what Reports' Search Standards asks (docs/reports-block.md). */
export const standardsLookup = {
  search: async (ctx: RequestContext, text: string, options?: { projectId?: string | null }): Promise<StandardClause[]> =>
    (await searchClauses(ctx, text, { projectId: options?.projectId })).map((found) => ({
      reference: found.clauseId,
      bookTitle: found.bookTitle,
      code: found.code,
      version: found.version,
      // Reports writes "Cl 3.7.2" for a bare number; tables and figures keep their word.
      clause: found.kind === "CLAUSE" ? found.number : found.label,
      clauseHeading: found.heading || null,
      extract: null,
      jobEdition: found.jobEdition,
      superseded: found.superseded,
    })),
  open: (reference: string) => `/standards/clause/${reference}`,
};

// ---------------------------------------------------------------- moving in, leaving, clean-up

/**
 * Books moved in from somewhere else (Settings › Reports' Standards books,
 * apps/web/src/instrumentation.ts), as the business's books. Skips any the
 * business already has. Returns the new book id for each one given.
 */
export async function moveInBusinessBooks(companyId: string, books: { key: string; title: string; code: string; version: string; createdById: string }[]): Promise<Map<string, string>> {
  const made = new Map<string, string>();
  for (const book of books) {
    const twin = await db.standardsBook.findFirst({ where: { companyId, ownerId: null, code: { equals: book.code, mode: "insensitive" }, version: { equals: book.version, mode: "insensitive" } }, select: { id: true } });
    if (twin) {
      made.set(book.key, twin.id);
      continue;
    }
    const saved = await db.$transaction(async (tx) => {
      const created = await tx.standardsBook.create({ data: { companyId, title: book.title, code: book.code, version: book.version, createdById: book.createdById } });
      await audit(tx, { blockId: MOD, actorId: null, companyId, entityType: "StandardsBook", entityId: created.id, action: "moved_in", diff: { name: standardName(book.code, book.version), from: "Settings › Reports" } });
      return created;
    });
    made.set(book.key, saved.id);
  }
  return made;
}

/** Someone left the business: their own books stop being shared there. */
export async function memberLeft(payload: unknown) {
  const { companyId, userId } = (payload ?? {}) as { companyId?: string; userId?: string };
  if (!companyId || !userId) return;
  await db.standardsBookShare.deleteMany({ where: { companyId, book: { ownerId: userId } } });
}

/** A job removed for good: its editions go. No files to hand back. */
export async function purgeProject(projectId: string): Promise<string[]> {
  await db.standardsJobEdition.deleteMany({ where: { projectId } });
  return [];
}

export async function companyUsage(companyId: string) {
  const [books, notes] = await Promise.all([db.standardsBook.count({ where: { companyId } }), db.standardsNote.count({ where: { companyId } })]);
  return [
    { count: books, one: "Standards book", many: "Standards books" },
    { count: notes, one: "Standards Note", many: "Standards Notes" },
  ];
}

/** The business is gone for good: its books, Notes, job editions and shares. People's own books stay theirs. */
export async function purgeCompany(companyId: string) {
  await db.standardsJobEdition.deleteMany({ where: { companyId } });
  await db.standardsBookShare.deleteMany({ where: { companyId } });
  await db.standardsNote.deleteMany({ where: { companyId } });
  await db.standardsNoteLink.updateMany({ where: { bookId: { in: (await db.standardsBook.findMany({ where: { companyId }, select: { id: true } })).map((book) => book.id) } }, data: { bookId: null } });
  await db.standardsBook.deleteMany({ where: { companyId } });
}
