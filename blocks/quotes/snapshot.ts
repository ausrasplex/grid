// What a sent quote looks like, frozen (QuoteRevision.snapshot), and its
// totals once the customer picks optional extras. No imports beyond the
// money maths, so it runs the same on the customer's phone and the server.

import { calculate, groupBySection, withKits, type Totals } from "./money.ts";
import type { LineStandard } from "@grid/core";

export interface QuoteSnapshot {
  number: string;
  revision: string | null;
  title: string;
  date: string;
  validUntil: string;
  client: {
    name: string;
    contactName: string | null;
    /** A person at a business: their role and the business (missing on quotes sent before businesses). */
    role?: string | null;
    businessName?: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    abn: string | null;
  } | null;
  siteAddress: string | null;
  clientView: "ITEMISED" | "SECTIONS" | "LUMP";
  intro: string | null;
  terms: string | null;
  lines: {
    section: string | null;
    description: string;
    qty: number;
    unit: string;
    unitCents: number;
    amountCents: number;
    taxLabel: string;
    /** 0.1 for 10%. Missing in quotes sent before 3b (worked out from taxByCode). */
    taxRate?: number;
    optional: boolean;
    /**
     * Added as part of a Kit (docs/kits-block.md): every line of one Kit has
     * the same group. "LINE" shows the Kit as one line on the PDF, with its
     * description under it; "ITEMISED" shows each line. Missing on quotes
     * sent before Kits.
     */
    kit?: { group: string; name: string; detail: string | null; qty: number; display: "LINE" | "ITEMISED" } | null;
    /** "As per AS/NZS 3000:2018 Cl 3.7.2" lines under it (docs/standards-block.md). Missing on quotes sent before. */
    standards?: string[];
    /** The same Standards with their details, so an invoice made from the quote keeps them linked. */
    standardRefs?: LineStandard[];
  }[];
  totals: { subtotalExCents: number; taxCents: number; totalCents: number; optionsIncCents: number; taxByCode: { label: string; rate: number; taxCents: number }[] };
  tax: {
    taxName: string;
    pricesIncludeTax: boolean;
    /** Missing before 3b: "LINE". */
    rounding?: "LINE" | "TOTAL";
    currency: string;
    locale: string;
    registrationLabel: string;
    registrationNumber: string | null;
    documentTitle: string;
  };
  /** `id` since Dec 2026 (whose signature goes on it). */
  preparedBy: { id?: string; name: string; email: string };
  /**
   * The sender's signature as it was when sent (docs/templates-block.md
   * "Signatures"), so {signature} on the PDF never changes. Missing before
   * Dec 2026, and on drafts (drawn for whoever is preparing it).
   */
  signature?: import("@grid/block-templates/signature-rules").FrozenSignature | null;
  /** Sent with a link to accept and sign online (3b). */
  acceptOnline?: boolean;
  /**
   * The document template version it's drawn with (templates block). Quotes
   * sent before templates have none and keep the built-in layout.
   */
  templateVersionId?: string | null;
  templateName?: string | null;
  /**
   * The Terms & conditions PDF it went with (docs/quotations-block.md "Terms
   * & conditions files"): on the end of the PDF or as a separate file.
   */
  termsFile?: {
    docId: string;
    versionId: string;
    name: string;
    version: number;
    fileId: string;
    sha256: string;
    pages: number;
    placement: "END" | "SEPARATE";
  } | null;
}

/** The indexes of a snapshot's optional lines. */
export const optionIndexes = (snapshot: QuoteSnapshot) => snapshot.lines.flatMap((line, index) => (line.optional ? [index] : []));

/** Totals with the chosen optional extras (line indexes) included. */
export function totalsFor(snapshot: QuoteSnapshot, chosen: number[]): Totals {
  const rateOf = (line: QuoteSnapshot["lines"][number]) => line.taxRate ?? snapshot.totals.taxByCode.find((code) => code.label === line.taxLabel)?.rate ?? 0;
  const codes = new Map<string, { id: string; label: string; rate: number }>();
  const lines = snapshot.lines.map((line, index) => {
    const rate = rateOf(line);
    const id = `${line.taxLabel}|${rate}`;
    if (!codes.has(id)) codes.set(id, { id, label: line.taxLabel, rate });
    return { qty: line.qty, unitCents: line.unitCents, taxCodeId: id, optional: line.optional, chosen: line.optional && chosen.includes(index) };
  });
  return calculate(lines, { pricesIncludeTax: snapshot.tax.pricesIncludeTax, rounding: snapshot.tax.rounding ?? "LINE", codes: [...codes.values()] });
}

type SnapshotLine = QuoteSnapshot["lines"][number];

/** A row on the PDF or the client's page: a line, or a whole Kit shown as one line. */
export type DisplayRow = SnapshotLine & {
  /** The line's index in the snapshot (a one-line Kit: its first line's). */
  index: number;
  /** Shown under the description: a one-line Kit's description. */
  detail?: string | null;
  /** A one-line Kit: how many lines it stands for. */
  kitLines?: number;
};

/**
 * The rows to show, in order: lines as they are, except a Kit shown as one
 * line becomes a single row ("Replace downlight × 6 — $540") with its
 * description under it. Optional extras are never folded into a Kit's row.
 * Indexes stay the snapshot's, so chosen extras still match.
 */
export function displayRows(lines: SnapshotLine[]): DisplayRow[] {
  const rows: DisplayRow[] = [];
  for (const group of groupBySection(lines.map((line) => ({ ...line, kitGroup: line.kit && !line.optional ? line.kit.group : null })))) {
    for (const entry of withKits(group.items)) {
      if (entry.kind === "line") {
        const { kitGroup: _kitGroup, ...line } = entry.item.line;
        rows.push({ ...line, index: entry.item.index });
        continue;
      }
      const first = entry.items[0]!.line;
      const kit = first.kit!;
      if (kit.display !== "LINE") {
        for (const { line, index } of entry.items) {
          const { kitGroup: _kitGroup, ...rest } = line;
          rows.push({ ...rest, index });
        }
        continue;
      }
      const amountCents = entry.items.reduce((total, { line }) => total + line.amountCents, 0);
      const labels = [...new Set(entry.items.map(({ line }) => line.taxLabel).filter(Boolean))];
      const quantity = kit.qty > 0 ? kit.qty : 1;
      rows.push({
        section: first.section,
        description: kit.name,
        detail: kit.detail,
        // One line for the Kit: its lines' Standards, each once.
        standards: [...new Set(entry.items.flatMap(({ line }) => line.standards ?? []))],
        standardRefs: entry.items.flatMap(({ line }) => line.standardRefs ?? []).filter((ref, position, all) => all.findIndex((other) => other.sourceReference === ref.sourceReference && other.code === ref.code && other.clause === ref.clause) === position),
        qty: quantity,
        unit: "each",
        unitCents: Math.round(amountCents / quantity),
        amountCents,
        taxLabel: labels.join(", "),
        taxRate: labels.length === 1 ? first.taxRate : undefined,
        optional: false,
        kit,
        index: entry.items[0]!.index,
        kitLines: entry.items.length,
      });
    }
  }
  return rows;
}
