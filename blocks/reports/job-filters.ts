// Loose ends on the Jobs table's Filters dialog (core `jobFilters` hook,
// Dec 2026): jobs with a report still in draft (not sent). The Checklist adds
// its own choice to the same group. docs/stage-2-projects.md "The Jobs table".

import { can, requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { db } from "@grid/db";

export async function jobFilters(ctx: RequestContext, projectIds: string[]): Promise<ListFilterGroup[]> {
  if (!can(ctx, "reports.view") || !projectIds.length) return [];
  const companyId = requireCompany(ctx);
  const drafts = await db.report.findMany({ where: { companyId, deletedAt: null, projectId: { in: projectIds }, status: "DRAFT" }, select: { projectId: true }, distinct: ["projectId"] });
  return [
    {
      key: "looseEnds",
      title: "Loose ends",
      order: 50,
      options: [{ value: "reportDraft", label: "Report not sent" }],
      matches: Object.fromEntries(drafts.map((report) => [report.projectId, ["reportDraft"]])),
    },
  ];
}
