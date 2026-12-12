// Where Standards are used on invoices (the core standardsUsedOn hook,
// docs/standards-block.md "Used on"): drafts and invoices not yet paid in
// full, with a line done to one of these clauses, on jobs this business can
// see (the job may be finished: that's when invoices are made).

import type { RequestContext, StandardUse } from "@grid/core";
import { db } from "@grid/db";
import { canSeeJob } from "@grid/block-projects";

const STATUS_WORDS: Record<string, string> = { DRAFT: "Draft", WAITING: "Unpaid", SENT: "Unpaid", PART_PAID: "Part paid" };

interface Row {
  invoiceId: string;
  number: string | null;
  title: string;
  status: string;
  projectId: string | null;
  description: string;
}

export async function standardsUsedOn(ctx: RequestContext, sourceBlockId: string, references: string[]): Promise<StandardUse[]> {
  if (!ctx.companyId || !references.length || !ctx.permissions.has("invoices.view")) return [];
  const rows = await db.$queryRaw<Row[]>`
    SELECT DISTINCT i."id" AS "invoiceId", i."number", i."title", i."status"::text AS "status", i."projectId", l."description", l."sort"
    FROM "InvoiceLine" l
    JOIN "Invoice" i ON i."id" = l."invoiceId"
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l."standards") = 'array' THEN l."standards" ELSE '[]'::jsonb END) AS standard
    WHERE i."companyId" = ${ctx.companyId} AND i."deletedAt" IS NULL AND i."status"::text IN ('DRAFT', 'WAITING', 'SENT', 'PART_PAID')
      AND standard->>'sourceBlockId' = ${sourceBlockId} AND standard->>'sourceReference' = ANY(${references})
    ORDER BY l."sort" ASC`;
  const seen = new Map<string, boolean>();
  const byInvoice = new Map<string, Row[]>();
  for (const row of rows) {
    if (row.projectId && !seen.has(row.projectId)) seen.set(row.projectId, await canSeeJob(ctx, row.projectId));
    if (row.projectId && !seen.get(row.projectId)) continue;
    byInvoice.set(row.invoiceId, [...(byInvoice.get(row.invoiceId) ?? []), row]);
  }
  return [...byInvoice.values()].map((lines) => {
    const first = lines[0]!;
    const more = new Set(lines.map((line) => line.description)).size - 1;
    return {
      group: "Quotes and invoices",
      title: `${first.number ?? "Draft invoice"} ${first.title}`.trim(),
      meta: `Line: ${first.description.split("\n")[0]}${more > 0 ? ` and ${more} more` : ""}`,
      href: `/invoices/${first.invoiceId}`,
      badge: STATUS_WORDS[first.status] ?? first.status,
    };
  });
}
