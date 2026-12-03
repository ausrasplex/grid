// Analytics' numbers (docs/analytics-block.md). Read-only: every metric is
// worked out live from what the rest of Grid already keeps; nothing here
// asks anyone to enter anything. Company-scoped through ctx.companyId.

import type { RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { addDays, daysBetween, daysCovered, localDay, partOn, weekStart, zonedMoment, type TimeOffDays } from "@grid/block-scheduling";
import { rank, weeksIn, type Period, type RankedEntry } from "./periods";

/** Moments for a period's days: from the first day's midnight to the midnight after the last. */
const momentsOf = (period: Pick<Period, "firstDay" | "lastDay">) => ({ gte: zonedMoment(period.firstDay), lt: zonedMoment(addDays(period.lastDay, 1)) });

/** The business's jobs: its own, and ones it's on in someone else's contract chain. Deleted jobs never count. */
const jobsOfBusiness = (companyId: string) => ({
  OR: [{ hostCompanyId: companyId }, { companies: { some: { companyId } } }],
  deletedAt: null,
});

// ─── Clients ────────────────────────────────────────────────────────────

export interface LeadSourcesResult {
  /** Ranked, without "Not recorded". */
  sources: RankedEntry[];
  notRecorded: number;
  /** Every job counted, "Not recorded" included. */
  jobTotal: number;
}

/**
 * Lead sources of jobs that came in (were created) in the period. A job
 * counts under its own "How this job came in" when set, else its client's.
 * Hidden lead sources still count.
 */
export async function leadSources(ctx: RequestContext, period: Period, limit?: number): Promise<LeadSourcesResult> {
  const companyId = ctx.companyId!;
  const jobs = await db.project.findMany({ where: { ...jobsOfBusiness(companyId), createdAt: momentsOf(period) }, select: { leadSourceId: true, clientId: true } });
  const clientIds = [...new Set(jobs.map((job) => job.clientId).filter((id): id is string => !!id))];
  const [clients, names] = await Promise.all([
    db.client.findMany({ where: { companyId, id: { in: clientIds } }, select: { id: true, leadSourceId: true } }),
    db.leadSource.findMany({ where: { companyId }, select: { id: true, name: true } }),
  ]);
  const clientSource = new Map(clients.map((client) => [client.id, client.leadSourceId]));
  const nameOf = new Map(names.map((source) => [source.id, source.name]));
  const counts = new Map<string, number>();
  let notRecorded = 0;
  for (const job of jobs) {
    const sourceId = job.leadSourceId ?? (job.clientId ? clientSource.get(job.clientId) : null) ?? null;
    if (!sourceId || !nameOf.has(sourceId)) {
      notRecorded++;
      continue;
    }
    counts.set(sourceId, (counts.get(sourceId) ?? 0) + 1);
  }
  const sources = rank(
    [...counts].map(([id, count]) => ({ key: id, label: nameOf.get(id)!, count })),
    limit,
  );
  return { sources, notRecorded, jobTotal: jobs.length };
}

export interface NewVsRepeatResult {
  /** Clients whose first ever job came in this period. */
  newClients: { id: string; name: string }[];
  /** Clients with a job this period who'd had one before. */
  repeatClients: { id: string; name: string }[];
}

/** Clients with a job that came in this period: new (their first job) or repeat. Jobs with no client aren't counted. */
export async function newVsRepeat(ctx: RequestContext, period: Period): Promise<NewVsRepeatResult> {
  const companyId = ctx.companyId!;
  const jobsThisPeriod = await db.project.findMany({
    where: { ...jobsOfBusiness(companyId), createdAt: momentsOf(period), clientId: { not: null } },
    select: { clientId: true },
  });
  const clientIds = [...new Set(jobsThisPeriod.map((job) => job.clientId!))];
  if (!clientIds.length) return { newClients: [], repeatClients: [] };
  const [earlierJobs, clients] = await Promise.all([
    db.project.findMany({
      where: { ...jobsOfBusiness(companyId), clientId: { in: clientIds }, createdAt: { lt: momentsOf(period).gte } },
      select: { clientId: true },
      distinct: ["clientId"],
    }),
    db.client.findMany({ where: { companyId, id: { in: clientIds } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const hadEarlier = new Set(earlierJobs.map((job) => job.clientId));
  return {
    newClients: clients.filter((client) => !hadEarlier.has(client.id)),
    repeatClients: clients.filter((client) => hadEarlier.has(client.id)),
  };
}

// ─── Locations ──────────────────────────────────────────────────────────

export interface TopSuburbsResult {
  suburbs: RankedEntry[];
  /** Jobs whose site has no suburb (only a name, or overseas). */
  noSuburb: number;
  jobTotal: number;
}

/** Suburbs of the sites of jobs that came in this period, most jobs first. */
export async function topSuburbs(ctx: RequestContext, period: Period, limit?: number): Promise<TopSuburbsResult> {
  const companyId = ctx.companyId!;
  const jobs = await db.project.findMany({ where: { ...jobsOfBusiness(companyId), createdAt: momentsOf(period) }, select: { siteId: true } });
  const sites = await db.site.findMany({ where: { id: { in: [...new Set(jobs.map((job) => job.siteId))] } }, select: { id: true, suburb: true, state: true } });
  const suburbOf = new Map(sites.map((site) => [site.id, site.suburb?.trim() ? { name: site.suburb.trim(), state: site.state?.trim() ?? "" } : null]));
  const counts = new Map<string, RankedEntry>();
  let noSuburb = 0;
  for (const job of jobs) {
    const suburb = suburbOf.get(job.siteId);
    if (!suburb) {
      noSuburb++;
      continue;
    }
    // "Richmond VIC" and "Richmond NSW" are different places.
    const key = `${suburb.name.toLowerCase()}|${suburb.state.toUpperCase()}`;
    const entry = counts.get(key) ?? { key, label: [suburb.name, suburb.state.toUpperCase()].filter(Boolean).join(" "), count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  return { suburbs: rank([...counts.values()], limit), noSuburb, jobTotal: jobs.length };
}

// ─── Workload ───────────────────────────────────────────────────────────

export interface JobsCompletedResult {
  count: number;
  previousCount: number;
}

/**
 * Jobs marked finished in the period, by the day they were marked
 * (`completedAt`). A reopened job stops counting; finished again, it counts
 * on its new day: once, never twice.
 */
export async function jobsCompleted(ctx: RequestContext, period: Period, previous: Period): Promise<JobsCompletedResult> {
  const companyId = ctx.companyId!;
  const countIn = (span: Period) => db.project.count({ where: { ...jobsOfBusiness(companyId), status: "COMPLETED", completedAt: momentsOf(span) } });
  const [count, previousCount] = await Promise.all([countIn(period), countIn(previous)]);
  return { count, previousCount };
}

export interface CompletedJobsDetail {
  /** Monday of each week that touches the period, and how many were finished that week (within the period). */
  perWeek: { monday: string; count: number }[];
  jobs: { id: string; name: string; completedOn: string }[];
}

/** The full view: finished jobs per week, and the list. */
export async function completedJobsDetail(ctx: RequestContext, period: Period): Promise<CompletedJobsDetail> {
  const companyId = ctx.companyId!;
  const rows = await db.project.findMany({
    where: { ...jobsOfBusiness(companyId), status: "COMPLETED", completedAt: momentsOf(period) },
    select: { id: true, name: true, completedAt: true },
    orderBy: { completedAt: "desc" },
  });
  const jobs = rows.map((row) => ({ id: row.id, name: row.name, completedOn: localDay(row.completedAt!) }));
  const perWeek = weeksIn(period.firstDay, period.lastDay).map((monday) => ({
    monday,
    count: jobs.filter((job) => weekStart(job.completedOn) === monday).length,
  }));
  return { perWeek, jobs };
}

export interface WorkloadResult {
  /** Visit-days counted (a visit over three days counts three times). */
  countedVisitTotal: number;
  /** Different jobs those visits are on. */
  distinctJobTotal: number;
  /** Weeks counted: up to this week, less weeks away. */
  countedWeekTotal: number;
  /** Weeks left out because the whole working week (Mon–Fri) was time off. */
  awayWeekTotal: number;
  /** countedVisitTotal ÷ countedWeekTotal, one decimal. Null with no weeks counted. */
  averagePerWeek: number | null;
  perWeek: { monday: string; visits: number; isAway: boolean }[];
  /** Visit-days on each day of the week, Monday first. */
  perWeekday: number[];
}

/**
 * Visits in the period, as days: booked or done and not tentative
 * (cancelled and tentative never count). A visit over several days counts
 * once per day. Only weeks up to this one count, so the average isn't
 * dragged down by weeks still to come. A week away is one where Monday to
 * Friday are all whole days of approved time off for everyone in the
 * business (a sole trader: just them).
 */
export async function workload(ctx: RequestContext, period: Period, today = localDay(new Date())): Promise<WorkloadResult> {
  const companyId = ctx.companyId!;
  const lastCountedDay = [period.lastDay, addDays(weekStart(today), 6)].sort()[0]!;
  const counted: Period = { ...period, lastDay: lastCountedDay };
  const empty: WorkloadResult = { countedVisitTotal: 0, distinctJobTotal: 0, countedWeekTotal: 0, awayWeekTotal: 0, averagePerWeek: null, perWeek: [], perWeekday: [0, 0, 0, 0, 0, 0, 0] };
  if (counted.lastDay < counted.firstDay) return empty;

  const range = momentsOf(counted);
  const [visits, members, timeOff] = await Promise.all([
    db.visit.findMany({
      where: { companyId, deletedAt: null, isTentative: false, status: { in: ["BOOKED", "DONE"] }, startsAt: { lt: range.lt }, endsAt: { gt: range.gte } },
      select: { projectId: true, startsAt: true, endsAt: true },
    }),
    db.membership.findMany({ where: { companyId, status: "ACTIVE" }, select: { userId: true } }),
    db.leave.findMany({
      where: { companyId, status: "APPROVED", startsOn: { lte: new Date(`${counted.lastDay}T00:00:00Z`) }, endsOn: { gte: new Date(`${weekStart(counted.firstDay)}T00:00:00Z`) } },
      select: { userId: true, startsOn: true, endsOn: true, firstDayPart: true, lastDayPart: true },
    }),
  ]);

  const visitDays: { day: string; projectId: string }[] = [];
  for (const visit of visits) {
    for (const day of daysCovered(visit.startsAt, visit.endsAt)) {
      if (day >= counted.firstDay && day <= counted.lastDay) visitDays.push({ day, projectId: visit.projectId });
    }
  }

  // Away weeks: Monday to Friday all whole days off, for every member.
  const timeOffByUser = new Map<string, TimeOffDays[]>();
  for (const entry of timeOff) {
    const list = timeOffByUser.get(entry.userId) ?? [];
    list.push({ startsOn: entry.startsOn.toISOString().slice(0, 10), endsOn: entry.endsOn.toISOString().slice(0, 10), firstDayPart: entry.firstDayPart, lastDayPart: entry.lastDayPart });
    timeOffByUser.set(entry.userId, list);
  }
  const memberIds = members.map((member) => member.userId);
  const isAwayWeek = (monday: string) =>
    memberIds.length > 0 &&
    memberIds.every((userId) =>
      daysBetween(monday, addDays(monday, 4)).every((day) => (timeOffByUser.get(userId) ?? []).some((entry) => partOn(entry, day) === "WHOLE")),
    );

  const perWeek = weeksIn(counted.firstDay, counted.lastDay).map((monday) => ({
    monday,
    visits: visitDays.filter((entry) => weekStart(entry.day) === monday).length,
    isAway: isAwayWeek(monday),
  }));
  const countedWeeks = perWeek.filter((week) => !week.isAway);
  const countedVisitTotal = countedWeeks.reduce((sum, week) => sum + week.visits, 0);
  const perWeekday = [0, 0, 0, 0, 0, 0, 0];
  for (const entry of visitDays) perWeekday[(new Date(`${entry.day}T00:00:00Z`).getUTCDay() + 6) % 7]!++;
  return {
    countedVisitTotal,
    distinctJobTotal: new Set(visitDays.map((entry) => entry.projectId)).size,
    countedWeekTotal: countedWeeks.length,
    awayWeekTotal: perWeek.length - countedWeeks.length,
    averagePerWeek: countedWeeks.length ? Math.round((countedVisitTotal / countedWeeks.length) * 10) / 10 : null,
    perWeek,
    perWeekday,
  };
}
