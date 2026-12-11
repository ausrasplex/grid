// Where Standards are used on Kits (the core standardsUsedOn hook,
// docs/standards-block.md "Used on"): saved Kits with a line done to one of
// these clauses.

import type { RequestContext, StandardUse } from "@grid/core";
import { db } from "@grid/db";

interface Row {
  kitId: string;
  name: string;
  timesUsed: number;
  description: string;
}

export async function standardsUsedOn(ctx: RequestContext, sourceBlockId: string, references: string[]): Promise<StandardUse[]> {
  if (!ctx.companyId || !references.length || !ctx.permissions.has("kits.view")) return [];
  const rows = await db.$queryRaw<Row[]>`
    SELECT DISTINCT k."id" AS "kitId", k."name", k."timesUsed", l."description", l."sort"
    FROM "KitLine" l
    JOIN "Kit" k ON k."id" = l."kitId"
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l."standards") = 'array' THEN l."standards" ELSE '[]'::jsonb END) AS standard
    WHERE k."companyId" = ${ctx.companyId} AND k."deletedAt" IS NULL
      AND standard->>'sourceBlockId' = ${sourceBlockId} AND standard->>'sourceReference' = ANY(${references})
    ORDER BY l."sort" ASC`;
  const byKit = new Map<string, Row[]>();
  for (const row of rows) byKit.set(row.kitId, [...(byKit.get(row.kitId) ?? []), row]);
  return [...byKit.values()].map((lines) => {
    const first = lines[0]!;
    const used = Number(first.timesUsed);
    return {
      group: "Kits",
      title: first.name,
      meta: [first.description ? `Line: ${first.description}` : null, used ? `added to ${used} quote${used === 1 ? "" : "s"}` : null].filter(Boolean).join(" · "),
      href: `/kits/${first.kitId}`,
      badge: "Kit",
    };
  });
}
