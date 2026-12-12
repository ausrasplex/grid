// What a job's accepted quotes agreed, as lines for an invoice
// (docs/invoices-block.md §1). Each accepted quote's sent revision: its
// lines plus the optional extras the client chose, shown the way the
// client saw them (a Kit shown as one line stays one line). A quote made
// outside Grid becomes one line for its total.

import type { LineStandard } from "@grid/core";
import { db } from "@grid/db";
import { displayRows, type QuoteSnapshot } from "./snapshot";
import { taxSettings } from "./service";

export interface AgreedLine {
  section: string | null;
  description: string;
  qty: number;
  unit: string;
  /** Per unit, cents, as the quote had it (incl. or excl. tax, per pricesIncludeTax). */
  unitCents: number;
  taxCodeId: string | null;
  taxLabel: string;
  /** 0.1 for 10%. */
  taxRate: number;
  /** Standards on the line, with their details (docs/standards-block.md). */
  standards?: LineStandard[];
}

export interface AgreedQuote {
  quoteId: string;
  number: string;
  title: string;
  clientId: string | null;
  pricesIncludeTax: boolean;
  lines: AgreedLine[];
}

const lineAmount = (qty: number, unitCents: number) => Math.round((Math.round(qty * 1000) * unitCents) / 1000);

/** The job's accepted quotes, oldest first, with the lines each agreed. */
export async function acceptedQuotesForJob(companyId: string, projectId: string): Promise<AgreedQuote[]> {
  const quotes = await db.quote.findMany({
    where: { companyId, projectId, status: "ACCEPTED", deletedAt: null },
    orderBy: { acceptedAt: "asc" },
    select: { id: true, number: true, title: true, clientId: true, pricesIncludeTax: true, currentRevisionId: true, acceptedOptions: true, uploadedTotal: true },
  });
  if (!quotes.length) return [];
  const settings = await taxSettings(companyId);
  const codeFor = (label: string, rate: number) => settings.codes.find((code) => code.label === label && Math.abs(code.rate - rate) < 0.00005 && !code.deleted) ?? null;
  const revisionIds = quotes.map((quote) => quote.currentRevisionId).filter((id): id is string => !!id);
  const revisions = new Map(
    (await db.quoteRevision.findMany({ where: { id: { in: revisionIds } }, select: { id: true, snapshot: true } })).map((revision) => [revision.id, revision.snapshot as unknown as QuoteSnapshot]),
  );

  return quotes.map((quote) => {
    const snapshot = quote.currentRevisionId ? revisions.get(quote.currentRevisionId) : undefined;
    if (!snapshot) {
      // Made outside Grid: one line for the total on its PDF (which includes tax).
      const code = settings.codes.find((candidate) => candidate.id === settings.defaultTaxCodeId) ?? settings.codes.find((candidate) => candidate.active) ?? null;
      const totalCents = quote.uploadedTotal == null ? 0 : Math.round(Number(quote.uploadedTotal) * 100);
      return {
        quoteId: quote.id,
        number: quote.number,
        title: quote.title,
        clientId: quote.clientId,
        pricesIncludeTax: true,
        lines: [{ section: null, description: `${quote.title} (quote ${quote.number})`, qty: 1, unit: "each", unitCents: totalCents, taxCodeId: code?.id ?? null, taxLabel: code?.label ?? "", taxRate: code?.rate ?? 0 }],
      };
    }
    const chosen = new Set(Array.isArray(quote.acceptedOptions) ? (quote.acceptedOptions as number[]) : []);
    // Only what was agreed: the lines, and the extras the client picked (as ordinary lines now).
    const agreed = snapshot.lines.flatMap((line, index) => (!line.optional ? [line] : chosen.has(index) ? [{ ...line, optional: false }] : []));
    const rateOf = (line: QuoteSnapshot["lines"][number]) => line.taxRate ?? snapshot.totals.taxByCode.find((code) => code.label === line.taxLabel)?.rate ?? 0;
    const lines = displayRows(agreed).map((row): AgreedLine => {
      const rate = rateOf(row);
      // A Kit shown as one line: its price per Kit, unless that doesn't come out even.
      const even = lineAmount(row.qty, row.unitCents) === row.amountCents;
      return {
        section: row.section,
        description: even ? row.description : `${row.description} × ${row.qty}`,
        qty: even ? row.qty : 1,
        unit: even ? row.unit : "each",
        unitCents: even ? row.unitCents : row.amountCents,
        taxCodeId: codeFor(row.taxLabel, rate)?.id ?? null,
        taxLabel: row.taxLabel,
        taxRate: rate,
        standards: row.standardRefs ?? [],
      };
    });
    return { quoteId: quote.id, number: quote.number, title: quote.title, clientId: quote.clientId, pricesIncludeTax: snapshot.tax.pricesIncludeTax, lines };
  });
}
