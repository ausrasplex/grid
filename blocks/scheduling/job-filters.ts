// Assigned to on the Jobs table's Filters dialog (core `jobFilters` hook,
// Dec 2026): the people with a visit booked or done on the job, since a job
// has no person of its own yet. Teams only: hidden while solo.
// docs/stage-2-projects.md "The Jobs table".

import { requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { db } from "@grid/db";

export async function jobFilters(ctx: RequestContext, projectIds: string[]): Promise<ListFilterGroup[]> {
  if (ctx.solo || !projectIds.length) return [];
  const companyId = requireCompany(ctx);
  const visits = await db.visit.findMany({
    where: { companyId, deletedAt: null, projectId: { in: projectIds }, status: { not: "CANCELLED" }, assignedUserId: { not: null } },
    select: { projectId: true, assignedUserId: true },
    distinct: ["projectId", "assignedUserId"],
  });
  const people = await db.user.findMany({ where: { id: { in: [...new Set(visits.map((visit) => visit.assignedUserId!))] } }, select: { id: true, name: true } });
  const matches: Record<string, string[]> = {};
  for (const visit of visits) matches[visit.projectId] = [...(matches[visit.projectId] ?? []), visit.assignedUserId!];
  return [
    {
      key: "assigned",
      title: "Assigned to",
      order: 35,
      // You first, then A to Z.
      options: people
        .sort((first, second) => (first.id === ctx.userId ? -1 : second.id === ctx.userId ? 1 : first.name.localeCompare(second.name, "en-AU")))
        .map((person) => ({ value: person.id, label: person.id === ctx.userId ? `${person.name} (me)` : person.name })),
      matches,
    },
  ];
}
