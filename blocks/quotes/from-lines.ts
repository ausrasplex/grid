// A quote from plain lines another Block hands over (the core quoteFromLines
// hook; docs/reports-block.md "Quote from a report"): each line is qty 1,
// each, $0, for the costs to be filled in. A job has one main quote
// (docs/stage-2-projects.md "Job first, then quote"), so:
//   - no quote on the job yet: a new quote on it
//   - the job's quote is still a draft: the lines are added to the end of it
//   - the job's quote has gone to the client or been accepted: a new job at
//     the same site, for the same client, with the new quote (until
//     Variations are built: then it becomes a Variation)

import { badRequest, forbidden, requireCompany, type QuoteFromLinesInput, type QuoteFromLinesResult, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { getProject } from "@grid/block-projects";
import { createQuote, taxSettings } from "./service";

const MOD = "quotes";

export async function quoteFromLines(ctx: RequestContext, input: QuoteFromLinesInput): Promise<QuoteFromLinesResult> {
  const companyId = requireCompany(ctx);
  if (!ctx.permissions.has("quotes.create")) throw forbidden("You can't write quotes");
  if (!input.lines.length) throw badRequest("Pick at least one item for the quote");
  if (input.lines.length > 500) throw badRequest("A quote can have up to 500 lines");
  const job = await getProject(ctx, input.projectId);

  const live = await db.quote.findFirst({
    where: { companyId, projectId: job.id, deletedAt: null, status: { in: ["DRAFT", "SENT", "ACCEPTED"] } },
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
    // The job's quote is out: the fixes go on a new job at the same site.
    const made = await createQuote(ctx, { title: input.title, clientId: job.clientId, siteId: job.siteId, siteAddress: undefined });
    target = { id: made.id, number: made.number, projectId: made.projectId!, how: "newJob" };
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
