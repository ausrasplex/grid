// Quote from a report (docs/reports-block.md "Quote from a report"): the
// picked items become lines on a quote, each titled from the item (with its
// Severity tag if asked), qty 1 at $0 for the costs to be filled in. Every
// line is fixed unless ticked as an optional extra. Reports doesn't need the
// Quotes Block: it asks through the core quoteFromLines hook.

import { app, badRequest, requireCompany, type LineStandard, type QuoteFromLinesResult, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { quoteLinesFor } from "./quote-lines";
import { reportFillValues } from "./pdf";
import { getReport, type StandardRefJson } from "./service";
import { fillReportText } from "./text-placeholders";
import type { MakeQuoteInput } from "./validation";

const MOD = "reports";

export interface ReportQuoteJson {
  quoteId: string;
  quoteNumber: string;
  projectId: string;
  how: QuoteFromLinesResult["how"];
  itemCount: number;
  createdAt: string;
}

/** Can this business make quotes from reports (the Quotes Block on)? */
export function canQuote(ctx: RequestContext): boolean {
  return ctx.permissions.has("quotes.create") && app().registry.blocks.some((block) => block.quoteFromLines && ctx.enabledBlocks.has(block.id));
}

export async function quotesFromReport(ctx: RequestContext, reportId: string): Promise<ReportQuoteJson[]> {
  const companyId = requireCompany(ctx);
  const rows = await db.reportQuote.findMany({ where: { reportId, companyId }, orderBy: { createdAt: "desc" } });
  return rows.map((row) => ({ quoteId: row.quoteId, quoteNumber: row.quoteNumber, projectId: row.projectId, how: row.how as QuoteFromLinesResult["how"], itemCount: row.itemIds.length, createdAt: row.createdAt.toISOString() }));
}

export async function makeQuote(ctx: RequestContext, reportId: string, input: MakeQuoteInput): Promise<ReportQuoteJson> {
  const companyId = requireCompany(ctx);
  // Works on drafts and issued reports alike: quoting the fixes doesn't change the report.
  const { report, job } = await getReport(ctx, reportId);
  const provider = app().registry.blocks.find((block) => block.quoteFromLines && ctx.enabledBlocks.has(block.id));
  if (!provider) throw badRequest("Switch on the Quotes Block in the Store to make a quote from a report");
  const fill = await reportFillValues(ctx, report, job);
  const lines = quoteLinesFor(
    // {placeholders} in titles are filled: a quote line says "Leaking meter in Laundry", not "{room}".
    report.items.map((item, index) => ({ id: item.id, title: fill.itemValues(item, index).item_title as string, severityName: item.severity?.name ?? null })),
    input,
  );
  if (!lines.length) throw badRequest("Pick at least one item for the quote");
  const from = `From report ${report.number}`;
  const result = await (await provider.quoteFromLines!())(ctx, {
    projectId: report.projectId,
    title: `Fixes – ${fillReportText(report.title, fill.values)}`,
    // An item's clauses from the Standards library go under its line ("As per …"); typed-in ones stay on the report.
    lines: lines.map(({ itemId, description, optional }) => ({ description, optional, standards: libraryStandards(report.items.find((item) => item.id === itemId)?.standards ?? []) })),
    from,
  });
  const row = await db.$transaction(async (tx) => {
    const saved = await tx.reportQuote.create({
      data: { reportId: report.id, companyId, quoteId: result.quoteId, quoteNumber: result.number, projectId: result.projectId, how: result.how, itemIds: lines.map((line) => line.itemId), createdById: ctx.userId },
    });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: report.projectId,
      entityType: "Report",
      entityId: report.id,
      action: "quote_made",
      diff: { number: report.number, quote: result.number, how: result.how, lines: lines.length, optional: lines.filter((line) => line.optional).length },
    });
    return saved;
  });
  return { quoteId: row.quoteId, quoteNumber: row.quoteNumber, projectId: row.projectId, how: result.how, itemCount: row.itemIds.length, createdAt: row.createdAt.toISOString() };
}

/** A report item's clauses that came from a Standards library, as quote line Standards. */
function libraryStandards(references: StandardRefJson[]): LineStandard[] {
  return references.flatMap((reference) =>
    reference.sourceBlockId && reference.sourceReference && reference.clause
      ? [{ sourceBlockId: reference.sourceBlockId, sourceReference: reference.sourceReference, code: reference.code, version: reference.version ?? "", bookTitle: reference.bookTitle ?? "", clause: reference.clause, heading: reference.clauseHeading }]
      : [],
  );
}
