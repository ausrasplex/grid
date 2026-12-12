// Standards on lines and items (docs/standards-block.md "Quote lines, Kits,
// invoices and the Checklist"): a clause picked from a Standards library
// (the standardsLookup hook) is kept on a quote line, Kit line, invoice line
// or Checklist item with a copy of its details, so it reads the same if the
// book changes or goes. Shown as its own small line: "As per AS/NZS
// 3000:2018 Cl 3.7.2". Pure apart from hasStandardsLibrary.

import { app } from "./app.ts";
import type { RequestContext } from "./block.ts";

export interface LineStandard {
  /** The library Block ("standards") and its id for the clause. */
  sourceBlockId: string;
  sourceReference: string;
  code: string;
  version: string;
  bookTitle: string;
  /** "3.7.2", or "Table 3.1" for a table or figure. */
  clause: string;
  heading: string | null;
}

/** "Cl 3.7.2" for a bare number; "Table 3.1" keeps its word. */
export const clauseWords = (clause: string) => (/^\d/.test(clause.trim()) ? `Cl ${clause.trim()}` : clause.trim());

/** "AS/NZS 3000:2018 Cl 3.7.2" */
export function lineStandardName(standard: Pick<LineStandard, "code" | "version" | "clause">): string {
  const name = standard.version?.trim() ? `${standard.code.trim()}:${standard.version.trim()}` : standard.code.trim();
  return standard.clause?.trim() ? `${name} ${clauseWords(standard.clause)}` : name;
}

/** What shows under the line, on screen and on the PDF: "As per AS/NZS 3000:2018 Cl 3.7.2". */
export const lineStandardText = (standard: Pick<LineStandard, "code" | "version" | "clause">) => `As per ${lineStandardName(standard)}`;

/** A line's stored list, tidied: anything that isn't one is dropped, and the same clause only once. */
export function readLineStandards(value: unknown): LineStandard[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const list: LineStandard[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    const text = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string).trim() : "");
    const standard: LineStandard = {
      sourceBlockId: text("sourceBlockId"),
      sourceReference: text("sourceReference"),
      code: text("code"),
      version: text("version"),
      bookTitle: text("bookTitle"),
      clause: text("clause"),
      heading: text("heading") || null,
    };
    if (!standard.code) continue;
    const key = standard.sourceReference ? `${standard.sourceBlockId}:${standard.sourceReference}` : lineStandardName(standard);
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(standard);
  }
  return list.slice(0, 20);
}

/** Is a Standards library (a Block answering standardsLookup) on for this business? */
export function hasStandardsLibrary(ctx: RequestContext): boolean {
  return app().registry.blocks.some((block) => block.standardsLookup && ctx.enabledBlocks.has(block.id));
}

/** One place a clause is used, for its "Used on" card (the standardsUsedOn hook). */
export interface StandardUse {
  /** The heading it's listed under: "Reports", "Quotes and invoices", "Kits", "Checklists". */
  group: string;
  title: string;
  /** "Line: Replace overloaded circuit breaker · Sent", "J-1042 Leaking water meter". */
  meta: string;
  href: string;
  /** A short tag: "Draft", "Sent", "Unpaid", "To do". */
  badge?: string | null;
}

/**
 * A Block that keeps Standards on its things answers this (docs/standards-block.md
 * "Used on"): where these clauses are used, only things still active (an
 * unpaid invoice, a report on an active job…) and only on jobs this person can see.
 */
export type StandardsUsedOnHook = (ctx: RequestContext, sourceBlockId: string, references: string[]) => Promise<StandardUse[]>;
