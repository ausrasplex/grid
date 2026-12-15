// The Quotes list page's data (Dec 2026, docs/quotations-block.md "Quotes
// list filters"): every quote matching the search, all statuses (the page
// counts and picks them itself, like Jobs and Sites), with its Filters
// dialog's groups. Client, Suburb, Assigned to and Lead source come from each
// quote's job (Jobs' own groups, `jobFilterGroups`); Type and Value are the
// quote's own.

import { requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { jobFilterGroups } from "@grid/block-projects";
import { db } from "@grid/db";
import { listQuotes } from "./service";

/** Groups the Quotes list borrows from its jobs. */
const FROM_JOBS = ["client", "suburb", "assigned", "lead"];

/** Value bands, in cents, smallest first: [value, label, up to (not including)]. */
const VALUE_BANDS: [string, string, number][] = [
  ["under1k", "Under $1,000", 1_000_00],
  ["1k-5k", "$1,000 to $5,000", 5_000_00],
  ["5k-20k", "$5,000 to $20,000", 20_000_00],
  ["over20k", "Over $20,000", Number.POSITIVE_INFINITY],
];

export async function quotesPage(ctx: RequestContext, options: { q?: string }) {
  const companyId = requireCompany(ctx);
  const rows = await listQuotes(ctx, { tab: "all", q: options.q, limit: 5000 });
  if (!rows.length) return { rows, filters: [] as ListFilterGroup[] };

  // The jobs' groups, each job's choices given to its quotes.
  const projectIds = [...new Set(rows.map((row) => row.projectId).filter((id): id is string => !!id))];
  const jobs = projectIds.length
    ? await db.project.findMany({ where: { id: { in: projectIds }, deletedAt: null }, select: { id: true, clientId: true, clientName: true, leadSourceId: true, siteId: true } })
    : [];
  const jobGroups = (await jobFilterGroups(ctx, jobs)).filter((group) => FROM_JOBS.includes(group.key));
  const groups: ListFilterGroup[] = jobGroups.map((group) => ({
    ...group,
    matches: Object.fromEntries(rows.filter((row) => row.projectId && group.matches[row.projectId]).map((row) => [row.id, group.matches[row.projectId!]!])),
  }));

  const kinds = rows.map((row) => ({ id: row.id, values: [row.variation ? "variation" : "main", ...(row.uploaded ? ["uploaded"] : [])] }));
  groups.push({
    key: "type",
    title: "Type",
    order: 45,
    options: [
      { value: "main", label: "Main quote" },
      { value: "variation", label: "Variation" },
      { value: "uploaded", label: "Uploaded PDF" },
    ],
    matches: Object.fromEntries(kinds.map((kind) => [kind.id, kind.values])),
  });
  groups.push({
    key: "value",
    title: "Value",
    order: 50,
    options: VALUE_BANDS.map(([value, label]) => ({ value, label })),
    matches: Object.fromEntries(rows.map((row) => [row.id, [VALUE_BANDS.find(([, , upTo]) => row.totalCents < upTo)![0]]])),
  });
  return { rows, filters: groups.filter((group) => group.options.length > 0).sort((first, second) => first.order - second.order) };
}
