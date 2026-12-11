// A quote from plain lines another Block hands over (the core quoteFromLines
// hook; docs/reports-block.md "Quote from a report"): each line is qty 1,
// each, $0, for the costs to be filled in. A job has one main quote and its
// Variations (docs/quotations-block.md "Variations"), so:
//   - no main quote on the job yet: a new main quote
//   - the main quote is still a draft: the lines are added to the end of it
//   - the main quote has gone to the client or been accepted: a new
//     Variation of it, on the same job (decided 11 Dec 2026)

import { badRequest, forbidden, readLineStandards, requireCompany, type QuoteFromLinesInput, type QuoteFromLinesResult, type RequestContext } from "@grid/core";
import type { Prisma } from "@grid/db";
import { audit, db } from "@grid/db";
import { getProject } from "@grid/block-projects";
import { createQuote, createVariation, taxSettings } from "./service";

const MOD = "quotes";

export async function quoteFromLines(ctx: RequestContext, input: QuoteFromLinesInput): Promise<QuoteFromLinesResult> {
  const companyId = requireCompany(ctx);
  if (!ctx.permissions.has("quotes.create")) throw forbidden("You can't write quotes");
  if (!input.lines.length) throw badRequest("Pick at least one item for the quote");
  if (input.lines.length > 500) throw badRequest("A quote can have up to 500 lines");
  const job = await getProject(ctx, input.projectId);

  const live = await db.quote.findFirst({
    where: { companyId, projectId: job.id, deletedAt: null, variationOfId: null, status: { in: ["DRAFT", "SENT", "ACCEPTED"] } },
    select: { id: true, number: true, status: true, uploadedFileId: true },
    orderBy: { createdAt: "desc" },
  });

  let target: { id: string; number: string; projectId: string; how: QuoteFromLinesResult["how"] };
  if (!live) {
    const made = await createQuote(ctx, { title: input.title, projectId: job.id, siteAddress: undefined });
    target = { id: made.id, number: made.number, projectId: job.id, how: "new" };
  } else if (live.status === "DRAFT" && !live.uploadedFileId) {
    target = { id: live.id, number: live.number, projectId: job.id, how: "added" };
  } else {
    // The main quote has gone out: the work goes on a Variation of it, on the same job.
    const made = await createVariation(ctx, live.id, { title: input.title });
    target = { id: made.id, number: made.number, projectId: job.id, how: "variation" };
  }

  const settings = await taxSettings(companyId);
  await db.$transaction(async (tx) => {
    const last = await tx.quoteLine.aggregate({ where: { quoteId: target.id }, _max: { sort: true } });
    const start = (last._max.sort ?? -1) + 1;
    await tx.quoteLine.createMany({
      data: input.lines.map((line, index) => ({
        quoteId: target.id,
        sort: start + index,
        kind: null,
        description: line.description,
        qty: 1,
        unit: "each",
        sell: 0,
        taxCodeId: settings.defaultTaxCodeId,
        optional: line.optional,
        standards: readLineStandards(line.standards ?? []) as unknown as Prisma.InputJsonValue,
      })),
    });
    await tx.quoteEvent.create({ data: { quoteId: target.id, type: "LINES_ADDED", byUserId: ctx.userId, note: `${input.from}: ${input.lines.length} line${input.lines.length === 1 ? "" : "s"} to price` } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: target.projectId,
      entityType: "Quote",
      entityId: target.id,
      action: "lines_added",
      diff: { number: target.number, from: input.from, lines: input.lines.length, optional: input.lines.filter((line) => line.optional).length },
    });
  });
  return { quoteId: target.id, number: target.number, projectId: target.projectId, how: target.how };
}
