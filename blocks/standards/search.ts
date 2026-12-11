// Standards search, Part 3 (docs/standards-block.md "Search"): one box finds
//   - clauses by number ("3.7.2", "Table 3.1") and heading words,
//   - Standards Notes by their title and words,
//   - pages of unlocked PDFs by their words (PostgreSQL full-text: stems,
//     "phrases in quotes", -word to leave out), each with the clause it sits in.
// Only books and Notes this person can see. From a job, its editions first.
// Jump to search shows the best few (the core jumpSearch hook).

import "server-only";
import type { JumpResult, RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { clauseLabel, codeKey, editionRank, standardName, type ClauseKind } from "./clause-text";
import { headingAtMatch, isContentsPage } from "./guess";
import { readWords } from "./pdfs";
import { searchClauses, visibleBookIds } from "./service";

export interface NoteHit {
  id: string;
  title: string;
  scope: "mine" | "business";
  /** The clauses it's linked to, short: "AS/NZS 3000:2018 Cl 2.6.3". */
  clauses: string[];
  /** A bit of its words around the match, matches between « and ». */
  snippet: string | null;
}

export interface PageHit {
  bookId: string;
  bookName: string;
  bookTitle: string;
  page: number;
  /** The words around the match, matches between « and ». */
  snippet: string;
  /** The clause the match sits in: the heading above it on the page, else the clause carried over. */
  clause: { id: string; label: string; heading: string } | null;
  /** The book's contents page: shown last, as "Contents". */
  contents: boolean;
  superseded: boolean;
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 1)
    .slice(0, 8);

/** "…the words «around» it…" from a Note's body, or null when the match was in the title. */
function snippetOf(body: string, terms: string[]): string | null {
  const lower = body.toLowerCase();
  const hit = terms
    .map((term) => lower.indexOf(term))
    .filter((index) => index >= 0)
    .sort((first, second) => first - second)[0];
  if (hit === undefined) return null;
  const start = Math.max(0, hit - 50);
  let text = body.slice(start, hit + 110).replace(/\s+/g, " ");
  for (const term of terms) text = text.replace(new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"), "«$1»");
  return `${start > 0 ? "…" : ""}${text.trim()}${hit + 110 < body.length ? "…" : ""}`;
}

export async function searchNotes(ctx: RequestContext, text: string, limit = 20): Promise<NoteHit[]> {
  const terms = words(text);
  if (!terms.length) return [];
  const anyOf: object[] = [{ ownerId: ctx.userId }];
  if (ctx.companyId) anyOf.push({ companyId: ctx.companyId });
  const notes = await db.standardsNote.findMany({
    where: {
      OR: anyOf,
      AND: terms.map((term) => ({
        OR: [
          { title: { contains: term, mode: "insensitive" as const } },
          { body: { contains: term, mode: "insensitive" as const } },
          {
            links: {
              some: {
                OR: [
                  { number: { startsWith: term, mode: "insensitive" as const } },
                  { heading: { contains: term, mode: "insensitive" as const } },
                  { code: { contains: term, mode: "insensitive" as const } },
                ],
              },
            },
          },
        ],
      })),
    },
    include: { links: { orderBy: { position: "asc" } } },
    orderBy: { updatedAt: "desc" },
    take: limit,
  });
  return notes.map((note) => ({
    id: note.id,
    title: note.title,
    scope: note.companyId ? "business" : "mine",
    clauses: note.links.map((link) => `${standardName(link.code, link.version)} ${clauseLabel(link.kind, link.number)}`),
    snippet: terms.every((term) => note.title.toLowerCase().includes(term)) ? null : snippetOf(note.body, terms),
  }));
}

interface PageRow {
  bookId: string;
  page: number;
  rank: number;
  snippet: string;
}

export async function searchPages(ctx: RequestContext, text: string, options: { projectId?: string | null; limit?: number } = {}): Promise<PageHit[]> {
  const query = text.trim().slice(0, 200);
  if (query.length < 2) return [];
  const bookIds = await visibleBookIds(ctx);
  if (!bookIds.length) return [];
  const headline = 'MaxWords=22, MinWords=8, MaxFragments=2, FragmentDelimiter=" … ", StartSel=«, StopSel=»';
  // The best pages first, then their snippets (ts_headline only for the ones shown).
  const rows = await db.$queryRaw<PageRow[]>`
    SELECT best."bookId", best."page", best.rank, ts_headline('english', left(p."text", 50000), q, ${headline}) AS snippet
    FROM (
      SELECT p."id", p."bookId", p."page", ts_rank(p."search", q) AS rank
      FROM "StandardsPdfPage" p CROSS JOIN websearch_to_tsquery('english', ${query}) q
      WHERE p."bookId" = ANY(${bookIds}) AND p."search" @@ q
      ORDER BY rank DESC
      LIMIT ${options.limit ?? 40}
    ) best
    JOIN "StandardsPdfPage" p ON p."id" = best."id"
    CROSS JOIN websearch_to_tsquery('english', ${query}) q
    ORDER BY best.rank DESC`;
  if (!rows.length) return [];
  const books = await db.standardsBook.findMany({
    where: { id: { in: [...new Set(rows.map((row) => row.bookId))] } },
    select: { id: true, code: true, version: true, title: true, supersededById: true },
  });
  const bookById = new Map(books.map((book) => [book.id, book]));
  // The clause each match sits in: the heading above the match on its page (from the word boxes), else the last clause starting before the page.
  const clauses = await db.standardsClause.findMany({
    where: { bookId: { in: books.map((book) => book.id) }, pdfPage: { not: null } },
    select: { id: true, bookId: true, kind: true, number: true, heading: true, pdfPage: true, sortKey: true },
    orderBy: [{ pdfPage: "asc" }, { sortKey: "asc" }],
  });
  const wordsByBook = new Map(await Promise.all(books.map(async (book) => [book.id, await readWords(book.id)] as const)));
  const clauseFor = (bookId: string, page: number) => {
    // Clauses and appendices: tables and figures sit inside them.
    const inBook = clauses.filter((clause) => clause.bookId === bookId && (clause.kind === "CLAUSE" || clause.kind === "APPENDIX"));
    const before = inBook.filter((clause) => clause.pdfPage! < page).at(-1);
    const onPage = inBook.filter((clause) => clause.pdfPage === page);
    const pageWords = wordsByBook.get(bookId)?.[page - 1];
    const heading = pageWords ? headingAtMatch(pageWords, query) : null;
    if (heading === "above") return before;
    if (heading) return onPage.find((clause) => clause.kind === heading.kind && clause.number === heading.number) ?? before;
    return onPage.at(0) ?? before;
  };
  const jobEditions = await jobEditionMap(ctx, options.projectId);
  return rows
    .map((row) => {
      const book = bookById.get(row.bookId)!;
      const pageWords = wordsByBook.get(row.bookId)?.[Number(row.page) - 1];
      const contents = !!pageWords && isContentsPage(pageWords);
      const inClause = contents ? undefined : clauseFor(row.bookId, Number(row.page));
      return {
        bookId: row.bookId,
        bookName: standardName(book.code, book.version),
        bookTitle: book.title,
        page: Number(row.page),
        snippet: row.snippet,
        clause: inClause ? { id: inClause.id, label: clauseLabel(inClause.kind as ClauseKind, inClause.number), heading: inClause.heading } : null,
        superseded: !!book.supersededById,
        contents,
        // Contents pages match nearly everything: they go last.
        rank: Number(row.rank) - editionRank(book, jobEditions) * 0.01 - (contents ? 1000 : 0),
      };
    })
    .sort((first, second) => second.rank - first.rank)
    .map(({ rank: _rank, ...hit }) => hit);
}

async function jobEditionMap(ctx: RequestContext, projectId: string | null | undefined) {
  const map = new Map<string, string>();
  if (!projectId || !ctx.companyId) return map;
  for (const row of await db.standardsJobEdition.findMany({ where: { companyId: ctx.companyId, projectId } })) if (row.bookId) map.set(codeKey(row.code), row.bookId);
  return map;
}

/** Everything at once, for /standards' search. */
export async function searchEverything(ctx: RequestContext, text: string, projectId: string | null = null) {
  const [clauses, notes, pages] = await Promise.all([searchClauses(ctx, text, { projectId, limit: 30 }), searchNotes(ctx, text), searchPages(ctx, text, { projectId })]);
  return { clauses, notes, pages };
}

/** The core jumpSearch hook: the best few for Jump to search. */
export const jumpSearch = {
  title: "Standards",
  search: async (ctx: RequestContext, text: string): Promise<JumpResult[]> => {
    if (text.trim().length < 2) return [];
    const [clauses, notes, pages] = await Promise.all([searchClauses(ctx, text, { limit: 4 }), searchNotes(ctx, text, 2), searchPages(ctx, text, { limit: 3 })]);
    return [
      ...clauses.map((hit) => ({
        id: `clause:${hit.clauseId}`,
        icon: "book",
        title: `${hit.label} ${hit.heading}`.trim(),
        meta: `${hit.name}${hit.superseded ? " · superseded" : ""}`,
        href: `/standards/clause/${hit.clauseId}`,
      })),
      ...notes.map((note) => ({ id: `note:${note.id}`, icon: "note", title: note.title, meta: ["Standards Note", ...note.clauses.slice(0, 2)].join(" · "), href: `/standards/note/${note.id}` })),
      // Contents pages aren't worth a line in Jump to.
      ...pages.filter((hit) => !hit.contents).map((hit) => ({
        id: `page:${hit.bookId}:${hit.page}`,
        icon: "file",
        title: hit.clause ? `${hit.clause.label} ${hit.clause.heading}`.trim() : hit.contents ? "Contents" : `Page ${hit.page}`,
        meta: `${hit.bookName} · PDF page ${hit.page} · ${hit.snippet.replace(/[«»]/g, "").slice(0, 90)}`,
        href: pdfHref(hit.bookId, hit.page, text),
      })),
    ];
  },
};

/** Opens a book's PDF at a page with the words found: /standards/book/<id>/pdf/<page>/<words>. */
export const pdfHref = (bookId: string, page: number, text?: string) => `/standards/book/${bookId}/pdf/${page}${text?.trim() ? `/${encodeURIComponent(text.trim())}` : ""}`;
