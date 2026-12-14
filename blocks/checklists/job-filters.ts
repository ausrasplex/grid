// Loose ends on the Jobs table's Filters dialog (core `jobFilters` hook,
// Dec 2026): jobs with checklist items not ticked yet. Reports adds "Report
// not sent" to the same group. docs/stage-2-projects.md "Job checklist".

import { requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { db } from "@grid/db";

export async function jobFilters(ctx: RequestContext, projectIds: string[]): Promise<ListFilterGroup[]> {
  if (!projectIds.length) return [];
  const companyId = requireCompany(ctx);
  const open = await db.checklistItem.findMany({ where: { companyId, projectId: { in: projectIds }, doneAt: null }, select: { projectId: true }, distinct: ["projectId"] });
  return [
    {
      key: "looseEnds",
      title: "Loose ends",
      order: 50,
      options: [{ value: "checklistLeft", label: "Checklist items left" }],
      matches: Object.fromEntries(open.map((item) => [item.projectId, ["checklistLeft"]])),
    },
  ];
}
