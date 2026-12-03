// Analytics on screen (docs/analytics-block.md): the Home widgets, and the
// full view each opens at /analytics/<metric>/<range>. Server components.

import type { ReactNode } from "react";
import { can, type RequestContext } from "@grid/core";
import { Alert, HomeTile, NumberWidget, PageHeader, Section, Stack, WidgetCard, cn, rowLines, type BlockHomeWidgets, type BlockPages, type HomeWidgetProps } from "@grid/ui";
import { localDay } from "@grid/block-scheduling";
import { DATE_RANGE_KEYS, busiestDays, percentChange, periodFor, rangeFromParam, type DateRangeKey, type PeriodWithPrevious, type RankedEntry } from "../periods";
import { completedJobsDetail, jobsCompleted, leadSources, newVsRepeat, topSuburbs, workload } from "../service";

// ─── Shared pieces ──────────────────────────────────────────────────────

const RANGE_WORDS: Record<DateRangeKey, string> = { thisWeek: "This week", thisMonth: "This month", thisQuarter: "This quarter", thisFinancialYear: "This financial year" };

/** The widget's dates, from its settings. */
const periodOf = (settings: HomeWidgetProps["settings"]) => periodFor(rangeFromParam(settings.dateRange as string | undefined), localDay(new Date()));

/** "1 Dec – 31 Dec 2026". */
function datesWords(period: { firstDay: string; lastDay: string }): string {
  const words = (day: string, withYear: boolean) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
  return `${words(period.firstDay, period.firstDay.slice(0, 4) !== period.lastDay.slice(0, 4))} – ${words(period.lastDay, true)}`;
}

const plural = (count: number, word: string, plural = `${word}s`) => `${count} ${count === 1 ? word : plural}`;

/** Where a widget opens: its full view, on the widget's dates. */
const fullViewOf = (slug: string, period: PeriodWithPrevious) => `/analytics/${slug}/${period.range}`;

/** A ranked list with bars; `total` makes each bar a share of it. */
function RankedList({ entries, total, showShare }: { entries: RankedEntry[]; total: number; showShare?: boolean }) {
  const biggest = Math.max(1, ...entries.map((entry) => entry.count));
  return (
    <ol className="flex flex-col gap-2.5">
      {entries.map((entry, index) => (
        <li key={entry.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              <span className="mr-1.5 text-muted-foreground tabular-nums">{index + 1}.</span>
              <span className="font-semibold">{entry.label}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              {entry.count}
              {showShare && total > 0 && <span className="ml-1.5 text-muted-foreground">{Math.round((entry.count / total) * 100)}%</span>}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-primary" style={{ width: `${(entry.count / biggest) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Columns for a run of weeks (Jobs finished, Visits per week). */
function WeekBars({ weeks }: { weeks: { monday: string; value: number; note?: string }[] }) {
  const biggest = Math.max(1, ...weeks.map((week) => week.value));
  return (
    <div className="flex h-44 items-end gap-1 overflow-x-auto pb-1" role="img" aria-label={weeks.map((week) => `Week of ${week.monday}: ${week.note ?? week.value}`).join(", ")}>
      {weeks.map((week) => (
        <div key={week.monday} className="flex min-w-9 flex-1 flex-col items-center gap-1">
          <span className="text-xs tabular-nums">{week.note ?? week.value}</span>
          <div className="flex h-28 w-full items-end">
            <div className={cn("w-full rounded-t", week.note ? "bg-muted" : "bg-primary")} style={{ height: `${week.note ? 100 : Math.max(2, (week.value / biggest) * 100)}%` }} />
          </div>
          <span className="text-[0.7rem] text-muted-foreground tabular-nums">
            {new Date(`${week.monday}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" })}
          </span>
        </div>
      ))}
    </div>
  );
}

const NOT_ENOUGH = "Not enough data yet.";

/** The headline number of a full view, above its list or chart. */
function BigLine({ children }: { children: ReactNode }) {
  return <p className="mb-4 text-2xl font-bold tracking-tight tabular-nums">{children}</p>;
}

// ─── Home widgets ───────────────────────────────────────────────────────

export const homeWidgets: BlockHomeWidgets = {
  "analytics.leadSources": async ({ ctx, look, title, settings }) => {
    const period = periodOf(settings);
    const result = await leadSources(ctx, period, Number(settings.topListLimit));
    const recorded = result.jobTotal - result.notRecorded;
    return (
      <WidgetCard
        look={look}
        title={title}
        subtitle={`${plural(result.jobTotal, "job")} came in${result.notRecorded ? ` · ${result.notRecorded} not recorded` : ""}`}
        href={fullViewOf("lead-sources", period)}
        linkLabel="See all"
        empty={result.sources.length ? null : NOT_ENOUGH}
      >
        <div className={cn("pb-4", look === "soft" ? "px-5" : "px-4 sm:px-6")}>
          <RankedList entries={result.sources} total={recorded} showShare />
        </div>
      </WidgetCard>
    );
  },

  "analytics.newVsRepeat": async ({ ctx, look, title, settings }) => {
    const period = periodOf(settings);
    const { newClients, repeatClients } = await newVsRepeat(ctx, period);
    const total = newClients.length + repeatClients.length;
    return (
      <WidgetCard look={look} title={title} href={fullViewOf("new-vs-repeat", period)} linkLabel="See all" empty={total ? null : NOT_ENOUGH}>
        <div className={cn("flex flex-col gap-3 pb-4", look === "soft" ? "px-5" : "px-4 sm:px-6")}>
          <div className="flex gap-6">
            <p>
              <span className="block text-3xl font-bold tabular-nums">{newClients.length}</span>
              <span className="text-sm text-muted-foreground">New</span>
            </p>
            <p>
              <span className="block text-3xl font-bold tabular-nums">{repeatClients.length}</span>
              <span className="text-sm text-muted-foreground">Repeat</span>
            </p>
          </div>
          <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-label={`${Math.round((repeatClients.length / Math.max(1, total)) * 100)}% repeat`}>
            <div className="h-full bg-primary" style={{ width: `${(newClients.length / Math.max(1, total)) * 100}%` }} />
          </div>
          <p className="text-sm text-muted-foreground">{total ? `${Math.round((repeatClients.length / total) * 100)}% came back to you.` : ""}</p>
        </div>
      </WidgetCard>
    );
  },

  "analytics.topSuburbs": async ({ ctx, look, title, settings }) => {
    const period = periodOf(settings);
    const result = await topSuburbs(ctx, period, Number(settings.topListLimit));
    return (
      <WidgetCard
        look={look}
        title={title}
        subtitle={plural(result.jobTotal, "job")}
        href={fullViewOf("top-suburbs", period)}
        linkLabel="See all"
        empty={result.suburbs.length ? null : NOT_ENOUGH}
      >
        <div className={cn("pb-4", look === "soft" ? "px-5" : "px-4 sm:px-6")}>
          <RankedList entries={result.suburbs} total={result.jobTotal - result.noSuburb} />
        </div>
      </WidgetCard>
    );
  },

  "analytics.jobsCompleted": async ({ ctx, look, title, settings }) => {
    const period = periodOf(settings);
    const { count, previousCount } = await jobsCompleted(ctx, period, period.previous);
    const change = percentChange(count, previousCount);
    return (
      <NumberWidget look={look} colour={1}>
        <HomeTile
          label={title}
          value={String(count)}
          foot={`${period.previous.label}: ${previousCount}${change === null ? "" : ` · ${change >= 0 ? "↑" : "↓"}${Math.abs(change)}%`}`}
          href={fullViewOf("jobs-finished", period)}
        />
      </NumberWidget>
    );
  },

  "analytics.averageVisitsPerWeek": async ({ ctx, look, title, settings }) => {
    const period = periodOf(settings);
    const result = await workload(ctx, period);
    return (
      <NumberWidget look={look} colour={2}>
        <HomeTile
          label={title}
          value={result.averagePerWeek === null ? "–" : `${result.averagePerWeek}`}
          foot={
            result.averagePerWeek === null
              ? result.awayWeekTotal
                ? "Away the whole time"
                : NOT_ENOUGH
              : `visits a week · across ${plural(result.distinctJobTotal, "job")}${result.awayWeekTotal ? ` · ${plural(result.awayWeekTotal, "week")} away left out` : ""}`
          }
          href={fullViewOf("visits-per-week", period)}
        />
      </NumberWidget>
    );
  },

  "analytics.busiestDays": async ({ ctx, look, title, settings }) => {
    const period = periodOf(settings);
    const result = await workload(ctx, period);
    const days = busiestDays(result.perWeekday, Math.min(7, Number(settings.topListLimit))).filter((day) => day.count > 0);
    return (
      <WidgetCard look={look} title={title} href={fullViewOf("busiest-days", period)} linkLabel="See all" empty={days.length ? null : NOT_ENOUGH}>
        <div className={cn("pb-4", look === "soft" ? "px-5" : "px-4 sm:px-6")}>
          <RankedList entries={days.map((day) => ({ ...day, label: day.label }))} total={result.perWeekday.reduce((sum, count) => sum + count, 0)} showShare />
        </div>
      </WidgetCard>
    );
  },
};

// ─── Full views ─────────────────────────────────────────────────────────

const METRICS: Record<string, { title: string; draw: (ctx: RequestContext, period: PeriodWithPrevious) => Promise<ReactNode> }> = {
  "lead-sources": { title: "Lead sources", draw: LeadSourcesView },
  "new-vs-repeat": { title: "New vs repeat clients", draw: NewVsRepeatView },
  "top-suburbs": { title: "Top suburbs", draw: TopSuburbsView },
  "jobs-finished": { title: "Jobs finished", draw: JobsFinishedView },
  "visits-per-week": { title: "Visits per week", draw: VisitsPerWeekView },
  "busiest-days": { title: "Busiest days", draw: BusiestDaysView },
};

/** This week / month / quarter / financial year, as links. */
function RangePicker({ slug, current }: { slug: string; current: DateRangeKey }) {
  return (
    <nav aria-label="Dates" className="flex flex-wrap gap-2">
      {DATE_RANGE_KEYS.map((range) => (
        <a
          key={range}
          href={`/analytics/${slug}/${range}`}
          aria-current={range === current ? "page" : undefined}
          className={cn(
            "inline-flex min-h-touch items-center rounded-full border px-4 text-sm font-semibold",
            range === current ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
          )}
        >
          {RANGE_WORDS[range]}
        </a>
      ))}
    </nav>
  );
}

async function LeadSourcesView(ctx: RequestContext, period: PeriodWithPrevious) {
  const [current, previous] = await Promise.all([leadSources(ctx, period), leadSources(ctx, period.previous)]);
  const recorded = current.jobTotal - current.notRecorded;
  const before = new Map(previous.sources.map((source) => [source.key, source.count]));
  return (
    <>
      <Section title="Where jobs came from" description="By the job's own “How this job came in”, else its client's “How did they find you?”.">
        <BigLine>{plural(current.jobTotal, "job")} came in</BigLine>
        {current.sources.length ? <RankedList entries={current.sources} total={recorded} showShare /> : <p className="text-muted-foreground">{NOT_ENOUGH}</p>}
        {current.notRecorded > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            Not recorded: {current.notRecorded}. Pick “How did they find you?” on the client to fill these in.
          </p>
        )}
      </Section>
      {current.sources.length > 0 && (
        <Section title={`Against ${period.previous.label.toLowerCase()}`}>
          <ul className={rowLines}>
            {current.sources.map((source) => {
              const change = percentChange(source.count, before.get(source.key) ?? 0);
              return (
                <li key={source.key} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="font-semibold">{source.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {before.get(source.key) ?? 0} → {source.count}
                    {change !== null && ` (${change >= 0 ? "↑" : "↓"}${Math.abs(change)}%)`}
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </>
  );
}

async function NewVsRepeatView(ctx: RequestContext, period: PeriodWithPrevious) {
  const { newClients, repeatClients } = await newVsRepeat(ctx, period);
  const list = (clients: { id: string; name: string }[]) =>
    clients.length ? (
      <ul className={rowLines}>
        {clients.map((client) => (
          <li key={client.id}>
            <a href={`/clients/${client.id}`} className="flex min-h-touch items-center py-2 font-semibold hover:underline">
              {client.name}
            </a>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-muted-foreground">None.</p>
    );
  return (
    <>
      <Section title="New clients" description="Their first job with you came in during these dates.">
        <BigLine>{newClients.length}</BigLine>
        {list(newClients)}
      </Section>
      <Section title="Repeat clients" description="They'd had a job with you before.">
        <BigLine>{repeatClients.length}</BigLine>
        {list(repeatClients)}
      </Section>
    </>
  );
}

async function TopSuburbsView(ctx: RequestContext, period: PeriodWithPrevious) {
  const result = await topSuburbs(ctx, period);
  return (
    <Section title="Suburbs" description="By the suburb of the job's site.">
      <BigLine>{plural(result.jobTotal, "job")} came in</BigLine>
      {result.suburbs.length ? <RankedList entries={result.suburbs} total={result.jobTotal - result.noSuburb} showShare /> : <p className="text-muted-foreground">{NOT_ENOUGH}</p>}
      {result.noSuburb > 0 && <p className="mt-3 text-sm text-muted-foreground">Sites with no suburb: {result.noSuburb}.</p>}
    </Section>
  );
}

async function JobsFinishedView(ctx: RequestContext, period: PeriodWithPrevious) {
  const [summary, detail] = await Promise.all([jobsCompleted(ctx, period, period.previous), completedJobsDetail(ctx, period)]);
  const change = percentChange(summary.count, summary.previousCount);
  return (
    <>
      <Section title="Each week" description={`${period.previous.label}: ${summary.previousCount}${change === null ? "" : ` (${change >= 0 ? "↑" : "↓"}${Math.abs(change)}%)`}. Counted on the day each was marked finished.`}>
        <BigLine>{plural(summary.count, "job finished", "jobs finished")}</BigLine>
        <WeekBars weeks={detail.perWeek.map((week) => ({ monday: week.monday, value: week.count }))} />
      </Section>
      <Section title="The jobs">
        {detail.jobs.length ? (
          <ul className={rowLines}>
            {detail.jobs.map((job) => (
              <li key={job.id}>
                <a href={`/jobs/${job.id}`} className="flex min-h-touch items-center justify-between gap-3 py-2 hover:underline">
                  <span className="font-semibold">{job.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {new Date(`${job.completedOn}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">None finished in these dates.</p>
        )}
      </Section>
    </>
  );
}

async function VisitsPerWeekView(ctx: RequestContext, period: PeriodWithPrevious) {
  const result = await workload(ctx, period);
  return (
    <Section
      title="Each week"
      description={`${plural(result.countedVisitTotal, "visit")} over ${plural(result.countedWeekTotal, "week")}${result.awayWeekTotal ? `; ${plural(result.awayWeekTotal, "week")} away left out` : ""}. Booked and done visits, not tentative or cancelled; a visit over several days counts each day. Weeks still to come aren't counted.`}
    >
      <BigLine>{result.averagePerWeek === null ? NOT_ENOUGH : `${result.averagePerWeek} visits a week · across ${plural(result.distinctJobTotal, "job")}`}</BigLine>
      <WeekBars weeks={result.perWeek.map((week) => ({ monday: week.monday, value: week.visits, note: week.isAway ? "Away" : undefined }))} />
    </Section>
  );
}

async function BusiestDaysView(ctx: RequestContext, period: PeriodWithPrevious) {
  const result = await workload(ctx, period);
  const total = result.perWeekday.reduce((sum, count) => sum + count, 0);
  return (
    <Section title="Days of the week" description="Busiest first. Booked and done visits, not tentative or cancelled.">
      <BigLine>{plural(total, "visit")}</BigLine>
      {total ? <RankedList entries={busiestDays(result.perWeekday)} total={total} showShare /> : <p className="text-muted-foreground">{NOT_ENOUGH}</p>}
    </Section>
  );
}

export const pages: BlockPages = {
  "": async ({ ctx, params: [slug, rangeParam] }) => {
    if (!can(ctx, "analytics.view")) return <Alert variant="error">Analytics is for the Owner. Ask them to give your role “See analytics”.</Alert>;
    const metric = slug ? METRICS[slug] : undefined;
    if (!metric) {
      return (
        <Stack>
          <PageHeader title="Analytics" subtitle="Add these as widgets on Home with Edit Home. Each opens here." />
          <Section>
            <ul className={rowLines}>
              {Object.entries(METRICS).map(([metricSlug, entry]) => (
                <li key={metricSlug}>
                  <a href={`/analytics/${metricSlug}/thisMonth`} className="flex min-h-touch items-center py-2 font-semibold hover:underline">
                    {entry.title}
                  </a>
                </li>
              ))}
            </ul>
          </Section>
        </Stack>
      );
    }
    const period = periodFor(rangeFromParam(rangeParam), localDay(new Date()));
    return (
      <Stack>
        <PageHeader title={metric.title} subtitle={`${period.label} · ${datesWords(period)}`} />
        <RangePicker slug={slug!} current={period.range} />
        {await metric.draw(ctx, period)}
      </Stack>
    );
  },
};
