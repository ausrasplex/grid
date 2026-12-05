// What a job's accepted quotes agreed (docs/materials-block.md §2, "Bring
// in from the accepted quote"): the material lines, with the optional
// extras only when the client chose them. The handover list adds these up
// by material. Accepted quotes can't be edited, so their lines are the
// ones that were signed, in the same order.

import "server-only";
import type { JobMaterialRow } from "@grid/core";
import { db } from "@grid/db";

export async function jobMaterials({ companyId, projectId }: { companyId: string; projectId: string }): Promise<JobMaterialRow[]> {
  const quotes = await db.quote.findMany({
    where: { companyId, projectId, status: "ACCEPTED", deletedAt: null },
    include: { lines: { orderBy: { sort: "asc" } } },
    orderBy: { acceptedAt: "asc" },
  });
  const rows: JobMaterialRow[] = [];
  for (const quote of quotes) {
    const chosen = new Set(Array.isArray(quote.acceptedOptions) ? (quote.acceptedOptions as number[]) : []);
    quote.lines.forEach((line, index) => {
      if (line.optional && !chosen.has(index)) return;
      // Labour, set prices and the like aren't on a handover sheet.
      if (line.kind !== "MATERIAL" || !line.materialId) return;
      rows.push({
        source: "QUOTE",
        label: `${quote.number}: ${line.description}`,
        levelId: null,
        groupId: quote.id,
        // Every material line is picked from Materials (Materials part 5).
        materialId: line.materialId,
        priceItemId: null,
        qty: Number(line.qty),
        fromPlans: !!line.takeoffKey,
      });
    });
  }
  return rows;
}
