// How books and clauses are written and sorted (docs/standards-block.md).
// Pure, so it's tested on its own (test/clause-text.test.ts).

export type ClauseKind = "CLAUSE" | "TABLE" | "FIGURE" | "APPENDIX";

/** "AS/NZS 3000" and "2018" → "AS/NZS 3000:2018". No version: just the code. */
export function standardName(code: string, version: string | null | undefined): string {
  const cleanVersion = version?.trim();
  return cleanVersion ? `${code.trim()}:${cleanVersion}` : code.trim();
}

/**
 * "AS/NZS 3000:2018" typed in one box → code "AS/NZS 3000", version "2018".
 * A version typed in its own box wins. Without a colon the whole thing is the code.
 */
export function splitStandardName(typed: string, typedVersion?: string | null): { code: string; version: string } {
  const text = typed.trim().replace(/\s+/g, " ");
  const colon = text.lastIndexOf(":");
  const ownVersion = typedVersion?.trim() ?? "";
  if (colon > 0 && colon < text.length - 1) return { code: text.slice(0, colon).trim(), version: ownVersion || text.slice(colon + 1).trim() };
  return { code: text.replace(/:$/, "").trim(), version: ownVersion };
}

/** The same code however it's typed: "as/nzs  3000" and "AS/NZS 3000" match. */
export const codeKey = (code: string) => code.trim().replace(/\s+/g, " ").toUpperCase();

const KIND_WORDS: [RegExp, ClauseKind][] = [
  [/^(?:table|tbl\.?)\s+/i, "TABLE"],
  [/^(?:figure|fig\.?)\s+/i, "FIGURE"],
  [/^(?:appendix|app\.?)\s+/i, "APPENDIX"],
  [/^(?:clause|cl\.?)\s+/i, "CLAUSE"],
];

/**
 * One line typed as you'd read it → kind, number and heading:
 * "3.7.2 Protection against overload", "Table 3.1 Minimum sizes",
 * "Appendix B Testing", "Cl 2.6.3 – RCDs". A dash or colon after the number is dropped.
 */
export function splitClause(typed: string): { kind: ClauseKind; number: string; heading: string } {
  let text = typed.trim().replace(/\s+/g, " ");
  let kind: ClauseKind = "CLAUSE";
  for (const [pattern, found] of KIND_WORDS) {
    if (pattern.test(text)) {
      kind = found;
      text = text.replace(pattern, "");
      break;
    }
  }
  const match = /^([A-Z]?\d+(?:\.\d+)*[A-Za-z]?|[A-Z](?:\.\d+)*)(?=$|[\s:–—-])\s*[:–—-]?\s*(.*)$/.exec(text);
  // A lone letter is only a number for an appendix ("Appendix B"), not "A heading".
  if (!match || (/^[A-Z]/.test(match[1]!) && !/\d/.test(match[1]!) && kind !== "APPENDIX")) return { kind, number: "", heading: text };
  return { kind, number: match[1]!, heading: match[2]!.trim() };
}

/**
 * Sorts numbers the way the book runs: 2 < 2.6 < 2.6.3 < 2.10 < 10, and
 * appendix letters after the numbers (A, A.1, B). Each part padded so plain text order works.
 */
export function clauseSortKey(kind: ClauseKind, number: string): string {
  const kindOrder = { CLAUSE: "1", TABLE: "2", FIGURE: "3", APPENDIX: "4" }[kind];
  const parts = number
    .trim()
    .split(".")
    .map((part) => {
      const digits = /^(\d+)([A-Za-z]*)$/.exec(part);
      if (digits) return `0${digits[1]!.padStart(6, "0")}${digits[2]!.toUpperCase()}`;
      return `1${part.toUpperCase().padEnd(7, " ")}`;
    });
  return `${kindOrder}|${parts.join(".")}`;
}

/** "Cl 3.7.2", "Table 3.1", "Figure 2.4", "Appendix B". */
export function clauseLabel(kind: ClauseKind, number: string): string {
  const word = { CLAUSE: "Cl", TABLE: "Table", FIGURE: "Figure", APPENDIX: "Appendix" }[kind];
  return `${word} ${number}`;
}

/** What a report or quote line says: "AS/NZS 3000:2018 Cl 3.7.2 – Protection against overload". */
export function referenceText(reference: { code: string; version?: string | null; kind: ClauseKind; number: string; heading?: string | null }): string {
  const line = `${standardName(reference.code, reference.version)} ${clauseLabel(reference.kind, reference.number)}`;
  return reference.heading?.trim() ? `${line} – ${reference.heading.trim()}` : line;
}

/** The parent in the tree: 3.7.2 → 3.7 → 3; a top number has none. */
export function parentNumber(number: string): string | null {
  const dot = number.lastIndexOf(".");
  return dot > 0 ? number.slice(0, dot) : null;
}

/**
 * Which edition comes first for a code: the job's edition, then the Current
 * one(s), then superseded ones. Current is set by hand on the book, never by
 * year (docs/standards-block.md "Editions").
 */
export function editionRank(book: { id: string; code: string; supersededById: string | null }, jobEditions: Map<string, string>): number {
  const jobBookId = jobEditions.get(codeKey(book.code));
  if (jobBookId === book.id) return 0;
  if (jobBookId) return book.supersededById ? 3 : 2;
  return book.supersededById ? 3 : 1;
}

/** An amendment as typed in the book's form. */
export interface Amendment {
  number: string;
  year: string;
  note: string;
}

/** "Amdt 3 (2023)" */
export const amendmentText = (amendment: Amendment) => `Amdt ${amendment.number}${amendment.year ? ` (${amendment.year})` : ""}`;

/** Reads the stored list, ignoring anything that isn't one. */
export function amendmentsOf(value: unknown): Amendment[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object")
    .map((entry) => ({ number: String(entry.number ?? "").trim(), year: String(entry.year ?? "").trim(), note: String(entry.note ?? "").trim() }))
    .filter((entry) => entry.number);
}
