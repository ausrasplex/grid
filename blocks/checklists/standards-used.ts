// Where Standards are used on job checklists (the core standardsUsedOn hook,
// docs/standards-block.md "Used on"): items not yet ticked, on jobs still
// active that this business can see.

import type { RequestContext, StandardUse } from "@grid/core";
import { db } from "@grid/db";
import { activeVisibleJobs } from "@grid/block-projects";

interface Row {
  itemId: string;
  projectId: string;
  text: string;
}

export async function standardsUsedOn(ctx: RequestContext, sourceBlockId: string, references: string[]): Promise<StandardUse[]> {
  if (!ctx.companyId || !references.length) return [];
  const rows = await db.$queryRaw<Row[]>`
    SELECT DISTINCT c."id" AS "itemId", c."projectId", c."text", c."position"
    FROM "ChecklistItem" c
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c."standards") = 'array' THEN c."standards" ELSE '[]'::jsonb END) AS standard
    WHERE c."companyId" = ${ctx.companyId} AND c."doneAt" IS NULL
      AND standard->>'sourceBlockId' = ${sourceBlockId} AND standard->>'sourceReference' = ANY(${references})
    ORDER BY c."position" ASC`;
  const jobs = await activeVisibleJobs(ctx, rows.map((row) => row.projectId));
  return rows
    .filter((row) => jobs.has(row.projectId))
    .map((row) => {
      const job = jobs.get(row.projectId)!;
      return { group: "Checklists", title: [job.jobNumber, job.name].filter(Boolean).join(" "), meta: `☐ ${row.text}`, href: `/jobs/${row.projectId}`, badge: "To do" };
    });
}
