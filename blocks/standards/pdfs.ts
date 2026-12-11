// Unlocked PDFs (docs/standards-block.md "Unlocked PDFs", Part 2): a book can
// carry one PDF that isn't locked (Service & Installation Rules, regulations,
// NZ standards). Grid reads its words once in the background
// ("standards.readPdf"): each page's text for search, the word boxes for find
// on page, the page pictures for the viewer, all kept in the cache except the
// text. Bought Australian Standards are locked: pdftotext can't open them,
// and the book says so (LOCKED), keeping just its typed clause index.
// From the words, Grid guesses the clause numbers and headings for you to
// tick before they're added.

import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { app, badRequest, notFound, type RequestContext } from "@grid/core";
import { attachFile, audit, cacheRoot, db, findWords, getRenderingSettings, pageDpi, pageText, pdfLongestSideInches, pdfWords, renderPdfPages, storedFilePath, type PdfWord } from "@grid/db";
import { clauseLabel, clauseSortKey, standardName, type ClauseKind } from "./clause-text";
import { guessClauses } from "./guess";
import { editableBookFor, visibleBookFor } from "./service";

const MOD = "standards";
/** Far more than any real page; keeps one odd page from making a huge row. */
const MAX_TEXT = 200_000;

const folderFor = (bookId: string) => cacheRoot("standards", bookId);
const pagesFolder = (bookId: string) => path.join(folderFor(bookId), "pages");
const wordsFile = (bookId: string) => path.join(folderFor(bookId), "words.json");
const exists = (file: string) => stat(/*turbopackIgnore: true*/ file).then(() => true, () => false);

export type PdfStatus = "READING" | "READY" | "LOCKED" | "NO_TEXT" | "FAILED";

// ---------------------------------------------------------------- attach, remove

/** Puts an uploaded PDF on a book (replacing any), and starts reading it. */
export async function attachPdf(ctx: RequestContext, bookId: string, fileId: string) {
  const book = await editableBookFor(ctx, bookId);
  const file = await db.storedFile.findUnique({ where: { id: fileId } });
  if (!file || file.mime !== "application/pdf") throw badRequest("Pick a PDF file");
  await db.$transaction(async (tx) => {
    // My own book's PDF is my own upload (POST /api/files?for=me); a business book's is the business's.
    await attachFile(tx, fileId, { companyId: book.ownerId ? null : book.companyId, userId: ctx.userId, blockId: MOD });
    if (book.pdfFileId) await tx.storedFile.update({ where: { id: book.pdfFileId }, data: { deletedAt: new Date() } });
    await tx.standardsPdfPage.deleteMany({ where: { bookId } });
    await tx.standardsBook.update({ where: { id: bookId }, data: { pdfFileId: fileId, pdfStatus: "READING", pdfPageCount: null, pdfReadAt: null } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId: book.ownerId ? undefined : (book.companyId ?? undefined),
      entityType: "StandardsBook",
      entityId: bookId,
      action: book.pdfFileId ? "pdf_replaced" : "pdf_added",
      diff: { name: standardName(book.code, book.version), file: file.originalName },
    });
  });
  await rm(folderFor(bookId), { recursive: true, force: true });
  await app().jobs.send("standards.readPdf", { bookId });
  return pdfState(ctx, bookId);
}

/** Takes the PDF off a book. Its clauses stay, without their PDF pages. */
export async function removePdf(ctx: RequestContext, bookId: string) {
  const book = await editableBookFor(ctx, bookId);
  if (!book.pdfFileId) return pdfState(ctx, bookId);
  await db.$transaction(async (tx) => {
    await tx.storedFile.update({ where: { id: book.pdfFileId! }, data: { deletedAt: new Date() } });
    await tx.standardsPdfPage.deleteMany({ where: { bookId } });
    await tx.standardsClause.updateMany({ where: { bookId }, data: { pdfPage: null } });
    await tx.standardsBook.update({ where: { id: bookId }, data: { pdfFileId: null, pdfStatus: null, pdfPageCount: null, pdfReadAt: null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: book.ownerId ? undefined : (book.companyId ?? undefined), entityType: "StandardsBook", entityId: bookId, action: "pdf_removed", diff: { name: standardName(book.code, book.version) } });
  });
  await rm(folderFor(bookId), { recursive: true, force: true });
  return pdfState(ctx, bookId);
}

/** Reads it again (after a failure, or Settings › Plans & PDFs' sharpness changed). */
export async function readAgain(ctx: RequestContext, bookId: string) {
  const book = await editableBookFor(ctx, bookId);
  if (!book.pdfFileId) throw badRequest("This book has no PDF");
  await db.standardsBook.update({ where: { id: bookId }, data: { pdfStatus: "READING" } });
  await rm(folderFor(bookId), { recursive: true, force: true });
  await app().jobs.send("standards.readPdf", { bookId });
  return pdfState(ctx, bookId);
}

// ---------------------------------------------------------------- reading (background job)

/** Why pdftotext couldn't open it: a lock or a password means a protected PDF. */
const lockedError = (error: unknown) => /encrypt|password|security handler|permission|drm/i.test(String((error as Error)?.message ?? error));

/** The "standards.readPdf" job: words, text for search, page pictures. Safe to run again. */
export async function readPdf(bookId: string) {
  const book = await db.standardsBook.findUnique({ where: { id: bookId } });
  if (!book?.pdfFileId) return;
  const file = await db.storedFile.findUnique({ where: { id: book.pdfFileId } });
  if (!file || file.purgedAt || file.deletedAt) return;
  const source = storedFilePath(file);
  const setStatus = (pdfStatus: PdfStatus, pdfPageCount: number | null = null) => db.standardsBook.update({ where: { id: bookId }, data: { pdfStatus, pdfPageCount, pdfReadAt: new Date() } });

  let pages: Awaited<ReturnType<typeof pdfWords>>;
  try {
    pages = await pdfWords(source);
  } catch (error) {
    console.error(`[standards] couldn't read the PDF on ${standardName(book.code, book.version)}`, error);
    await setStatus(lockedError(error) ? "LOCKED" : "FAILED");
    return;
  }
  const withWords = pages.filter((page) => page.words.length > 0).length;
  if (!pages.length) return void (await setStatus("FAILED"));
  // A locked PDF that opens anyway shows no words; a scan has none either.
  if (withWords === 0) return void (await setStatus(await looksLocked(source) ? "LOCKED" : "NO_TEXT", pages.length));

  await mkdir(pagesFolder(bookId), { recursive: true });
  await writeFile(wordsFile(bookId), JSON.stringify(pages.map((page) => page.words)));
  const { documents: level } = await getRenderingSettings();
  const sizes = await renderPdfPages(source, pagesFolder(bookId), { dpi: pageDpi(level, await pdfLongestSideInches(source)), timeoutMs: 20 * 60_000 });
  await writeFile(path.join(pagesFolder(bookId), "sizes.json"), JSON.stringify(sizes));

  const rows = pages.map((page, index) => ({ bookId, page: index + 1, text: pageText(page).slice(0, MAX_TEXT) })).filter((row) => row.text.trim());
  await db.$transaction(
    async (tx) => {
      await tx.standardsPdfPage.deleteMany({ where: { bookId } });
      if (rows.length) await tx.standardsPdfPage.createMany({ data: rows });
      await tx.$executeRaw`UPDATE "StandardsPdfPage" SET "search" = to_tsvector('english', "text") WHERE "bookId" = ${bookId}`;
      await tx.standardsBook.update({ where: { id: bookId }, data: { pdfStatus: "READY", pdfPageCount: pages.length, pdfReadAt: new Date() } });
    },
    { timeout: 120_000 },
  );
}

/** pdfinfo says "Encrypted: yes" for a protected PDF. */
async function looksLocked(file: string): Promise<boolean> {
  try {
    const { runTool } = await import("@grid/db");
    return /Encrypted:\s*yes/i.test(await runTool("pdfinfo", [file], 30_000));
  } catch (error) {
    return lockedError(error);
  }
}

// ---------------------------------------------------------------- what the book page shows

export interface PdfStateJson {
  status: PdfStatus | null;
  pageCount: number | null;
  fileName: string | null;
  /** Guessed clauses not yet in the index, once it's read. */
  newGuesses: number;
}

export async function pdfState(ctx: RequestContext, bookId: string): Promise<PdfStateJson> {
  const book = await visibleBookFor(ctx, bookId);
  if (!book.pdfFileId) return { status: null, pageCount: null, fileName: null, newGuesses: 0 };
  const file = await db.storedFile.findUnique({ where: { id: book.pdfFileId }, select: { originalName: true } });
  let newGuesses = 0;
  if (book.pdfStatus === "READY") newGuesses = (await guesses(ctx, bookId)).filter((guess) => !guess.inIndex).length;
  return { status: (book.pdfStatus as PdfStatus | null) ?? "READING", pageCount: book.pdfPageCount, fileName: file?.originalName ?? null, newGuesses };
}

export async function readWords(bookId: string): Promise<PdfWord[][] | null> {
  try {
    return JSON.parse(await readFile(/*turbopackIgnore: true*/ wordsFile(bookId), "utf8")) as PdfWord[][];
  } catch {
    return null;
  }
}

/** Words gone from the cache (cleared, or a restored backup): read them again in the background. */
async function wordsOrReread(bookId: string): Promise<PdfWord[][] | null> {
  const words = await readWords(bookId);
  if (words) return words;
  const book = await db.standardsBook.findUnique({ where: { id: bookId }, select: { pdfStatus: true } });
  if (book?.pdfStatus === "READY") {
    await db.standardsBook.update({ where: { id: bookId }, data: { pdfStatus: "READING" } });
    await app().jobs.send("standards.readPdf", { bookId });
  }
  return null;
}

// ---------------------------------------------------------------- guessed clauses

export interface GuessJson {
  kind: ClauseKind;
  number: string;
  heading: string;
  label: string;
  pdfPage: number | null;
  page: string | null;
  /** Already in the book's index (adding fills in its PDF page and printed page if they're empty). */
  inIndex: boolean;
}

export async function guesses(ctx: RequestContext, bookId: string): Promise<GuessJson[]> {
  await visibleBookFor(ctx, bookId);
  const words = await wordsOrReread(bookId);
  if (!words) return [];
  const existing = await db.standardsClause.findMany({ where: { bookId }, select: { kind: true, number: true } });
  const known = new Set(existing.map((clause) => `${clause.kind}|${clause.number}`));
  return guessClauses(words).map((guess) => ({ ...guess, label: clauseLabel(guess.kind, guess.number), inIndex: known.has(`${guess.kind}|${guess.number}`) }));
}

/** Adds the ticked guesses. Ones already in the index get their PDF page (and printed page, if empty). */
export async function addGuesses(ctx: RequestContext, bookId: string, picked: { kind: ClauseKind; number: string; heading: string; pdfPage: number | null; page: string | null }[]) {
  const book = await editableBookFor(ctx, bookId);
  if (!picked.length) throw badRequest("Tick at least one clause");
  const existing = await db.standardsClause.findMany({ where: { bookId } });
  const byKey = new Map(existing.map((clause) => [`${clause.kind}|${clause.number}`, clause]));
  let added = 0;
  let updated = 0;
  await db.$transaction(
    async (tx) => {
      for (const guess of picked) {
        const known = byKey.get(`${guess.kind}|${guess.number}`);
        if (known) {
          const data: { pdfPage?: number; page?: string } = {};
          if (guess.pdfPage && known.pdfPage !== guess.pdfPage) data.pdfPage = guess.pdfPage;
          if (guess.page && !known.page) data.page = guess.page;
          if (Object.keys(data).length) {
            await tx.standardsClause.update({ where: { id: known.id }, data });
            updated += 1;
          }
          continue;
        }
        await tx.standardsClause.create({
          data: { bookId, kind: guess.kind, number: guess.number, heading: guess.heading, page: guess.page, pdfPage: guess.pdfPage, sortKey: clauseSortKey(guess.kind, guess.number), createdById: ctx.userId },
        });
        added += 1;
      }
      await tx.standardsBook.update({ where: { id: bookId }, data: { updatedAt: new Date() } });
      await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId: book.ownerId ? undefined : (book.companyId ?? undefined), entityType: "StandardsBook", entityId: bookId, action: "clauses_from_pdf", diff: { name: standardName(book.code, book.version), added, updated } });
    },
    { timeout: 60_000 },
  );
  return { added, updated };
}

// ---------------------------------------------------------------- the viewer

/** The page pictures' sizes, for PageViewer. Not ready yet: null. */
export async function viewerPages(ctx: RequestContext, bookId: string): Promise<[number, number][] | null> {
  const book = await visibleBookFor(ctx, bookId);
  if (book.pdfStatus !== "READY") return null;
  try {
    return JSON.parse(await readFile(/*turbopackIgnore: true*/ path.join(pagesFolder(bookId), "sizes.json"), "utf8")) as [number, number][];
  } catch {
    await wordsOrReread(bookId);
    return null;
  }
}

export async function pageResponse(ctx: RequestContext, bookId: string, name: string) {
  if (!/^p\d{1,4}\.jpg$/.test(name)) throw notFound();
  await visibleBookFor(ctx, bookId);
  const full = path.join(pagesFolder(bookId), name);
  if (!(await exists(full))) throw notFound();
  const stats = await stat(/*turbopackIgnore: true*/ full);
  return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ full)) as ReadableStream, {
    headers: { "content-type": "image/jpeg", "content-length": String(stats.size), "cache-control": "private, max-age=86400" },
  });
}

/** Find on page: where the words are. */
export async function findInPdf(ctx: RequestContext, bookId: string, query: string) {
  await visibleBookFor(ctx, bookId);
  const words = await readWords(bookId);
  if (!words) return { matches: [], ready: false };
  return { matches: findWords(words.map((pageWords) => ({ words: pageWords })), query), ready: true };
}

/** Who can download the PDF itself: anyone who can see the book. */
export async function canReadBookFile(ctx: RequestContext, fileId: string): Promise<boolean> {
  const book = await db.standardsBook.findFirst({ where: { pdfFileId: fileId }, select: { id: true } });
  if (!book) return false;
  try {
    await visibleBookFor(ctx, book.id);
    return true;
  } catch {
    return false;
  }
}

/** A removed book: its pages go from the cache. */
export async function dropCache(bookId: string) {
  await rm(folderFor(bookId), { recursive: true, force: true });
}

