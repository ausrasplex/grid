// Quote on the Jobs table's Filters dialog (core `jobFilters` hook, Dec 2026):
// Draft, Sent (waiting on the client), Accepted, Declined or expired. A job
// matches each of its quotes' statuses, Variations included, so a sent
// Variation shows up when chasing quotes. Only for people who can see quotes.
// docs/stage-2-projects.md "The Jobs table".

import { can, requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { db } from "@grid/db";

const VALUE_OF: Record<string, string | undefined> = { DRAFT: "draft", SENT: "sent", ACCEPTED: "accepted", DECLINED: "lost", EXPIRED: "lost" };

export async function jobFilters(ctx: RequestContext, projectIds: string[]): Promise<ListFilterGroup[]> {
  if (!can(ctx, "quotes.view") || !projectIds.length) return [];
  const companyId = requireCompany(ctx);
  const quotes = await db.quote.findMany({
    where: { companyId, deletedAt: null, projectId: { in: projectIds }, status: { in: ["DRAFT", "SENT", "ACCEPTED", "DECLINED", "EXPIRED"] } },
    select: { projectId: true, status: true },
  });
  const matches: Record<string, string[]> = {};
  for (const quote of quotes) {
    const value = VALUE_OF[quote.status];
    if (!quote.projectId || !value) continue;
    matches[quote.projectId] = [...new Set([...(matches[quote.projectId] ?? []), value])];
  }
  // Jobs with no quote at all (still to quote).
  for (const projectId of projectIds) if (!matches[projectId]) matches[projectId] = ["none"];
  return [
    {
      key: "quote",
      title: "Quote",
      order: 41,
      options: [
        { value: "none", label: "No quote" },
        { value: "draft", label: "Draft" },
        { value: "sent", label: "Sent, waiting" },
        { value: "accepted", label: "Accepted" },
        { value: "lost", label: "Declined or expired" },
      ],
      matches,
    },
  ];
}
