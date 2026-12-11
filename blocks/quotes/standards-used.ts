// Where Standards are used on quotes (the core standardsUsedOn hook,
// docs/standards-block.md "Used on"): open and accepted quotes (drafts,
// sent, accepted) with a line done to one of these clauses, on jobs still
// active that this business can see. Each quote once, with its first such line.

import type { RequestContext, StandardUse } from "@grid/core";
import { db } from "@grid/db";
import { activeVisibleJobs } from "@grid/block-projects";

const STATUS_WORDS: Record<string, string> = { DRAFT: "Draft", SENT: "Sent", ACCEPTED: "Accepted" };

interface Row {
  quoteId: string;
  number: string;
  title: string;
  status: string;
  projectId: string | null;
  variationOfId: string | null;
  description: string;
  sort: number;
}

export async function standardsUsedOn(ctx: RequestContext, sourceBlockId: string, references: string[]): Promise<StandardUse[]> {
  if (!ctx.companyId || !references.length || !ctx.permissions.has("quotes.view")) return [];
  const rows = await db.$queryRaw<Row[]>`
    SELECT DISTINCT q."id" AS "quoteId", q."number", q."title", q."status"::text AS "status", q."projectId", q."variationOfId", l."description", l."sort"
    FROM "QuoteLine" l
    JOIN "Quote" q ON q."id" = l."quoteId"
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l."standards") = 'array' THEN l."standards" ELSE '[]'::jsonb END) AS standard
    WHERE q."companyId" = ${ctx.companyId} AND q."deletedAt" IS NULL AND q."status"::text IN ('DRAFT', 'SENT', 'ACCEPTED')
      AND standard->>'sourceBlockId' = ${sourceBlockId} AND standard->>'sourceReference' = ANY(${references})
    ORDER BY l."sort" ASC`;
  const jobs = await activeVisibleJobs(ctx, rows.flatMap((row) => (row.projectId ? [row.projectId] : [])));
  const byQuote = new Map<string, Row[]>();
  for (const row of rows) if (row.projectId && jobs.has(row.projectId)) byQuote.set(row.quoteId, [...(byQuote.get(row.quoteId) ?? []), row]);
  return [...byQuote.values()].map((lines) => {
    const first = lines[0]!;
    const job = jobs.get(first.projectId!)!;
    const more = new Set(lines.map((line) => line.description)).size - 1;
    return {
      group: "Quotes and invoices",
      title: `${first.number} ${first.title}`.trim(),
      meta: [`Line: ${first.description.split("\n")[0]}${more > 0 ? ` and ${more} more` : ""}`, [job.jobNumber, job.name].filter(Boolean).join(" ")].join(" · "),
      href: `/quotes/${first.quoteId}`,
      badge: `${first.variationOfId ? "Variation · " : ""}${STATUS_WORDS[first.status] ?? first.status}`,
    };
  });
}
