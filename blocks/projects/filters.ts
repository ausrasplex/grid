// Filters for the Jobs table and the Sites list (Dec 2026). Jobs' own groups
// (Client, Suburb, Lead source) plus every other Block's through the core
// `jobFilters` hook (Money, Quote, Assigned to, Loose ends). For Sites, this
// Block answers the core `siteFilters` hook with Client and Last job, since it
// knows the jobs. docs/stage-2-projects.md "The Jobs table", docs/navigation.md §4.

import "server-only";
import { app, can, mergeFilterGroups, optionsFromNames, requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { leadSourceNames } from "@grid/block-clients";

const VISIBLE = { in: ["ACTIVE", "COMPLETED"] as ("ACTIVE" | "COMPLETED")[] };

/** Client, A to Z. `id` is the row each job counts towards: the job, or its site on the Sites list. */
function clientGroup(jobs: { id: string; clientId: string | null; clientName: string | null }[], order: number): ListFilterGroup {
  const names = new Map<string, string>();
  const matches: Record<string, string[]> = {};
  let anyWithout = false;
  for (const job of jobs) {
    const value = job.clientId ?? "none";
    if (job.clientId) names.set(job.clientId, job.clientName ?? "Client");
    else anyWithout = true;
    matches[job.id] = [...new Set([...(matches[job.id] ?? []), value])];
  }
  const options = [...names].sort(([, first], [, second]) => first.localeCompare(second, "en-AU")).map(([value, label]) => ({ value, label }));
  return { key: "client", title: "Client", order, options: anyWithout ? [...options, { value: "none", label: "No client" }] : options, matches };
}

/** The Jobs table's filter groups for these jobs, every Block's joined in. */
export async function jobFilterGroups(
  ctx: RequestContext,
  jobs: { id: string; clientId: string | null; clientName: string | null; leadSourceId: string | null; siteId: string }[],
): Promise<ListFilterGroup[]> {
  const companyId = requireCompany(ctx);
  if (!jobs.length) return [];
  const groups: ListFilterGroup[] = [clientGroup(jobs, 20)];

  // Suburb, from each job's site address.
  const sites = await db.site.findMany({ where: { id: { in: [...new Set(jobs.map((job) => job.siteId))] } }, select: { id: true, suburb: true } });
  const suburbOf = new Map(sites.map((site) => [site.id, site.suburb?.trim() ?? ""]));
  groups.push({
    key: "suburb",
    title: "Suburb",
    order: 25,
    options: optionsFromNames(suburbOf.values()),
    matches: Object.fromEntries(jobs.filter((job) => suburbOf.get(job.siteId)).map((job) => [job.id, [suburbOf.get(job.siteId)!]])),
  });

  // Lead source: the job's own, else its client's. Only for people who can see clients.
  if (can(ctx, "clients.view")) {
    const clientIds = [...new Set(jobs.map((job) => job.clientId).filter((id): id is string => !!id))];
    const clients = clientIds.length ? await db.client.findMany({ where: { companyId, id: { in: clientIds } }, select: { id: true, leadSourceId: true } }) : [];
    const clientSource = new Map(clients.map((client) => [client.id, client.leadSourceId]));
    const sourceOf = new Map(jobs.map((job) => [job.id, job.leadSourceId ?? (job.clientId ? (clientSource.get(job.clientId) ?? null) : null)]));
    const names = await leadSourceNames(companyId, [...sourceOf.values()]);
    groups.push({
      key: "lead",
      title: "Lead source",
      order: 60,
      options: [...names].sort(([, first], [, second]) => first.localeCompare(second, "en-AU")).map(([value, label]) => ({ value, label })),
      matches: Object.fromEntries([...sourceOf].filter(([, sourceId]) => sourceId && names.has(sourceId)).map(([jobId, sourceId]) => [jobId, [sourceId!]])),
    });
  }

  // Everyone else's: Money, Quote, Assigned to, Loose ends…
  const projectIds = jobs.map((job) => job.id);
  for (const block of app().registry.blocks) {
    if (!block.jobFilters || !(block.required || ctx.enabledBlocks.has(block.id))) continue;
    try {
      groups.push(...(await (await block.jobFilters())(ctx, projectIds)));
    } catch (error) {
      // One Block failing shouldn't take the Jobs table down.
      console.error(`[projects] ${block.id} couldn't give job filters`, error);
    }
  }
  return mergeFilterGroups(groups);
}

const DAY = 86_400_000;

/**
 * Sites list (core `siteFilters` hook): Client (any of this business's jobs
 * there) and Last job (when this business last started or finished a job
 * there: in the last 3 months, 3 to 12 months ago, or over a year ago).
 */
export async function siteFilters(ctx: RequestContext, siteIds: string[]): Promise<ListFilterGroup[]> {
  const companyId = requireCompany(ctx);
  if (!siteIds.length) return [];
  const jobs = await db.project.findMany({
    where: { deletedAt: null, siteId: { in: siteIds }, companies: { some: { companyId, status: VISIBLE } } },
    select: { id: true, siteId: true, clientId: true, clientName: true, startedAt: true, completedAt: true },
  });
  const latest = new Map<string, number>();
  for (const job of jobs) {
    const when = Math.max(job.startedAt.getTime(), job.completedAt?.getTime() ?? 0);
    latest.set(job.siteId, Math.max(latest.get(job.siteId) ?? 0, when));
  }
  const now = Date.now();
  const ageOf = (when: number) => (now - when <= 91 * DAY ? "recent" : now - when <= 365 * DAY ? "year" : "older");
  return [
    clientGroup(
      jobs.map((job) => ({ ...job, id: job.siteId })),
      30,
    ),
    {
      key: "lastJob",
      title: "Last job",
      order: 40,
      options: [
        { value: "recent", label: "Last 3 months" },
        { value: "year", label: "3 to 12 months ago" },
        { value: "older", label: "Over a year ago" },
      ],
      matches: Object.fromEntries([...latest].map(([siteId, when]) => [siteId, [ageOf(when)]])),
    },
  ];
}
