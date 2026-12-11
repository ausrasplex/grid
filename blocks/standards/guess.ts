// Guessing a book's clauses from an unlocked PDF's words (docs/standards-block.md
// "Unlocked PDFs"). Best effort: you tick which to keep before they're added.
// Pure, so it's tested on its own (test/guess.test.ts).
//
//   - Lines are made from the words (same height on the page, left to right).
//   - A line starting with a number ("3.7.2 Protection against overload"),
//     "Table 3.1", "Figure 2.4" or "Appendix B" and then a heading is a clause.
//   - A contents line ("3.7.2 Protection against overload ........ 119") gives
//     the printed page; the same number found later in the body gives the PDF page.

import { clauseSortKey, type ClauseKind } from "./clause-text.ts";

/** One word: its box as fractions of the page [left, top, right, bottom], then its text (as pdftotext gives it). */
export type Word = [number, number, number, number, string];

export interface GuessedClause {
  kind: ClauseKind;
  number: string;
  heading: string;
  /** The PDF's own page (1 = the first), where it sits in the body. */
  pdfPage: number | null;
  /** The page number printed in the book, from the contents. */
  page: string | null;
}

/** Words on one page → its lines, top to bottom, each left to right. */
export function linesOf(words: Word[]): string[] {
  const sorted = [...words].sort((first, second) => first[1] - second[1] || first[0] - second[0]);
  const lines: { top: number; bottom: number; words: Word[] }[] = [];
  for (const word of sorted) {
    const height = Math.max(word[3] - word[1], 0.004);
    const line = lines.find((candidate) => Math.abs(candidate.top - word[1]) < height * 0.5);
    if (line) line.words.push(word);
    else lines.push({ top: word[1], bottom: word[3], words: [word] });
  }
  return lines
    .sort((first, second) => first.top - second.top)
    .map((line) =>
      line.words
        .sort((first, second) => first[0] - second[0])
        .map((word) => word[4])
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

const KIND_WORDS: [RegExp, ClauseKind][] = [
  [/^table\s+/i, "TABLE"],
  [/^figure\s+/i, "FIGURE"],
  [/^appendix\s+/i, "APPENDIX"],
];

/** A contents line ends in dot leaders and a page number. */
const CONTENTS_END = /\s*(?:\.\s*){3,}\s*(\d{1,4}|[ivxlc]{1,6})\s*$/i;

/** One line → a clause, or null. */
export function clauseFromLine(line: string): { kind: ClauseKind; number: string; heading: string; contentsPage: string | null } | null {
  let text = line.trim();
  let contentsPage: string | null = null;
  const contents = CONTENTS_END.exec(text);
  if (contents) {
    contentsPage = contents[1]!;
    text = text.slice(0, contents.index).trim();
  }
  let kind: ClauseKind = "CLAUSE";
  for (const [pattern, found] of KIND_WORDS) {
    if (pattern.test(text)) {
      kind = found;
      text = text.replace(pattern, "");
      break;
    }
  }
  const match = kind === "APPENDIX" ? /^([A-Z](?:\d+)?(?:\.\d+)*)\s*[:–—-]?\s+(.+)$/.exec(text) : /^([A-Z]?\d{1,3}(?:\.\d{1,3}){0,5})\s*[:–—-]?\s+(.+)$/.exec(text);
  if (!match) return null;
  const number = match[1]!;
  const heading = match[2]!.trim().replace(/\s+/g, " ");
  // A heading starts with a capital (or a bracket) and is mostly words, not a sentence of figures.
  if (!/^[A-Z(]/.test(heading)) return null;
  if (heading.length < 3 || heading.length > 160) return null;
  const letters = heading.replace(/[^A-Za-z]/g, "").length;
  if (letters < heading.length * 0.6) return null;
  // "2018 Edition", "1000 V": a top number that big isn't a clause.
  if (kind === "CLAUSE" && !number.includes(".") && Number(number.replace(/^[A-Z]/, "")) > 60) return null;
  // A heading is a phrase, not a sentence carrying on ("3.7.2 The cable shall be sized so that…" with a full stop mid-way).
  if (/\.\s+[a-z]/.test(heading)) return null;
  return { kind, number, heading: heading.replace(/[.:]$/, ""), contentsPage };
}

/**
 * Every page's words → the clauses found, in book order, one per number.
 * The body occurrence gives the PDF page; a contents line gives the printed page.
 */
export function guessClauses(pages: Word[][]): GuessedClause[] {
  const found = new Map<string, GuessedClause>();
  pages.forEach((words, pageIndex) => {
    for (const line of linesOf(words)) {
      const clause = clauseFromLine(line);
      if (!clause) continue;
      const key = `${clause.kind}|${clause.number}`;
      const known = found.get(key);
      if (clause.contentsPage) {
        if (!known) found.set(key, { kind: clause.kind, number: clause.number, heading: clause.heading, pdfPage: null, page: clause.contentsPage });
        else known.page ??= clause.contentsPage;
        continue;
      }
      // The body: the first time it's found as a heading is where it starts.
      if (!known) found.set(key, { kind: clause.kind, number: clause.number, heading: clause.heading, pdfPage: pageIndex + 1, page: null });
      else if (known.pdfPage === null) {
        known.pdfPage = pageIndex + 1;
        // The body heading is the real one; the contents may be cut short.
        if (clause.heading.length >= known.heading.length) known.heading = clause.heading;
      }
    }
  });
  return [...found.values()].sort((first, second) => clauseSortKey(first.kind, first.number).localeCompare(clauseSortKey(second.kind, second.number)));
}

/** The words of a search, loosely: no quotes, no "-left out" words, each cut to its stem-ish start. */
function searchTerms(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/["“”]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1 && !word.startsWith("-") && !["or", "and", "the"].includes(word))
    .map((word) => word.replace(/[^a-z0-9.]/g, ""))
    .filter(Boolean)
    .map((word) => (word.length > 5 ? word.slice(0, word.length - 2) : word));
}

/**
 * Which heading on a page a search match sits under (Inside PDFs, docs/standards-block.md
 * "Search"): the first line with a searched word, then the last clause heading at
 * or above it on that page. "above" when the match comes before any heading on the
 * page (it's in the clause carried over from the page before); null when no line matches.
 */
export function headingAtMatch(words: Word[], query: string): { kind: ClauseKind; number: string } | "above" | null {
  const terms = searchTerms(query);
  if (!terms.length) return null;
  const sorted = [...words].sort((first, second) => first[1] - second[1] || first[0] - second[0]);
  const lines: { top: number; words: Word[] }[] = [];
  for (const word of sorted) {
    const height = Math.max(word[3] - word[1], 0.004);
    const line = lines.find((candidate) => Math.abs(candidate.top - word[1]) < height * 0.5);
    if (line) line.words.push(word);
    else lines.push({ top: word[1], words: [word] });
  }
  lines.sort((first, second) => first.top - second.top);
  const texts = lines.map((line) =>
    line.words
      .sort((first, second) => first[0] - second[0])
      .map((word) => word[4])
      .join(" "),
  );
  const matchIndex = texts.findIndex((text) => terms.some((term) => text.toLowerCase().includes(term)));
  if (matchIndex < 0) return null;
  for (let index = matchIndex; index >= 0; index--) {
    const clause = clauseFromLine(texts[index]!);
    if (clause && !clause.contentsPage && (clause.kind === "CLAUSE" || clause.kind === "APPENDIX")) return { kind: clause.kind, number: clause.number };
  }
  return "above";
}

/** A contents page: three or more lines ending in dot leaders and a page number. */
export function isContentsPage(words: Word[]): boolean {
  return linesOf(words).filter((line) => CONTENTS_END.test(line)).length >= 3;
}
