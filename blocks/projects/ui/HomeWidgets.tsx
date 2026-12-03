// Jobs' widgets on Home (docs/home-widgets.md): Overview (the Soft look's
// hero card), On site now (where you're booked or checked in), Active jobs
// and the Active jobs number.
import { can } from "@grid/core";
import { Button, HomeTile, Icon, NumberWidget, WidgetCard, cn, type BlockHomeWidgets, type HomeWidgetProps } from "@grid/ui";
import { activeJobCounts, myActiveJobs, onSiteNow } from "../service";
import { JobRows } from "./JobRows";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

async function Overview({ ctx, look, title, widgetKeysOnHome }: HomeWidgetProps) {
  const showOnSite = !widgetKeysOnHome.has("projects.onSiteNow");
  const [counts, now] = await Promise.all([activeJobCounts(ctx), showOnSite ? onSiteNow(ctx) : Promise.resolve(null)]);
  const canStart = can(ctx, "projects.create");
  const headline = counts.jobs ? `${plural(counts.jobs, "active job")} on ${plural(counts.sites, "site")}.` : "No active jobs yet.";
  // On a job now (checked in, or a visit on): that job. Else your next visit today, else the day's greeting.
  const linkClass = "mt-3 inline-flex min-h-touch items-center gap-1 text-sm font-semibold opacity-90 hover:opacity-100";
  const onSiteLink = !now ? null : !counts.jobs ? (
    <p className="mt-3 text-sm opacity-80">{canStart ? "Start a job with New job, then everything builds up from the site." : "Jobs you're on show here."}</p>
  ) : now.state === "here" ? (
    <a href={now.href} className={linkClass}>
      On site now: {now.job.name}
      {now.untilText ? ` · ${now.untilText}` : ""} <Icon name="chevron-right" className="size-4" />
    </a>
  ) : now.next ? (
    <a href={now.next.href} className={linkClass}>
      Next: {now.next.timeText} · {now.next.job.name} <Icon name="chevron-right" className="size-4" />
    </a>
  ) : (
    <p className="mt-3 text-sm opacity-80">
      <span className="font-semibold">{now.greeting.title}</span> {now.greeting.message}
    </p>
  );
  if (look === "soft") {
    return (
      <section data-slot="widget" className="flex h-full flex-col justify-center rounded-[18px] bg-hero p-5 text-hero-foreground sm:p-6">
        <p className="text-sm opacity-80">{title === "Overview" ? "Across your jobs" : title}</p>
        <p className="mt-2 text-[1.625rem] leading-tight font-bold tracking-[-0.02em]">{headline}</p>
        {onSiteLink}
      </section>
    );
  }
  return (
    <WidgetCard look={look} title={title === "Overview" ? "Across your jobs" : title} href={counts.jobs ? "/sites" : undefined} linkLabel="Sites">
      <div className="px-4 pb-4 sm:px-6">
        <p className="text-2xl font-bold tracking-tight">{headline}</p>
        <div className="text-muted-foreground">{onSiteLink}</div>
      </div>
    </WidgetCard>
  );
}

/**
 * On site now (docs/stage-2-projects.md "On site now"): the job you're
 * checked in to, else your visit on right now. Otherwise the day's greeting,
 * with your next visit today under it.
 */
async function OnSiteNow({ ctx, look, title, widgetKeysOnHome }: HomeWidgetProps) {
  const now = await onSiteNow(ctx);
  // Nothing on and Today is on this Home: Today's heading is the greeting, so no second card.
  if (now.state === "free" && widgetKeysOnHome.has("scheduling.today")) return false;
  if (now.state === "here") {
    return (
      <a
        data-slot="widget"
        href={now.href}
        className={cn("flex h-full flex-col bg-accent p-4 text-accent-foreground transition-opacity hover:opacity-90 sm:p-5", look === "soft" ? "rounded-[24px]" : "rounded-xl")}
      >
        <span className="text-xs font-semibold tracking-wide uppercase opacity-80">{title}</span>
        <span className="mt-1 block text-xl font-bold">{now.job.name}</span>
        <span className="mt-0.5 block truncate text-sm opacity-90">{now.site.address}</span>
        {(now.label || now.untilText) && <span className="mt-0.5 block text-sm opacity-90">{[now.label, now.untilText].filter(Boolean).join(" · ")}</span>}
        <span className="flex-1" />
        <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold">
          Carry on <Icon name="chevron-right" className="size-4" />
        </span>
      </a>
    );
  }
  const { jobs } = await activeJobCounts(ctx);
  const canStart = can(ctx, "projects.create");
  if (!jobs) {
    return (
      <WidgetCard look={look} title="Start your first job">
        <div className={cn("pb-5", look === "soft" ? "px-5" : "px-4 sm:px-6")}>
          <p className="mb-4 text-muted-foreground">Type the address and give it a name. The site, its history and its notes build up from there.</p>
          {canStart && (
            <Button asChild size="lg">
              <a href="/jobs/new">New job</a>
            </Button>
          )}
        </div>
      </WidgetCard>
    );
  }
  // 6px in from the card's edges with rounded corners, so its hover is a block inside the card (Dec 2026).
  const padding = look === "soft" ? "mx-1.5 mb-1.5 px-3.5" : "mx-1.5 mb-1.5 px-2.5 sm:px-4.5";
  // Nothing on: no "On site now" title; the day's greeting is the heading ("Smoko?") with its message under it.
  return (
    <WidgetCard look={look} title={now.greeting.title} subtitle={now.greeting.message}>
      {now.next ? (
        <a href={now.next.href} className={cn("flex min-h-touch-lg items-center gap-3 rounded-lg py-3 hover:bg-hover", padding)}>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-sm font-bold text-primary">
            <Icon name="calendar" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">
              Next: {now.next.timeText} · {now.next.job.name}
            </span>
            <span className="block truncate text-sm text-muted-foreground">{[now.next.label, now.next.site.address].filter(Boolean).join(" · ")}</span>
          </span>
          <Icon name="chevron-right" className="size-5 shrink-0 text-muted-foreground" />
        </a>
      ) : (
        <div className="pb-2" />
      )}
    </WidgetCard>
  );
}

async function ActiveJobs({ ctx, look, title, size }: HomeWidgetProps) {
  const [jobs, counts] = await Promise.all([myActiveJobs(ctx, size === "normal" ? 6 : 8), activeJobCounts(ctx)]);
  return (
    <WidgetCard
      look={look}
      title={title}
      subtitle={counts.jobs ? `${counts.jobs} active` : undefined}
      href={counts.jobs ? "/sites" : undefined}
      empty={jobs.length ? null : "Start a job and it shows here."}
    >
      <JobRows ctx={ctx} jobs={jobs} showSite />
    </WidgetCard>
  );
}

async function ActiveJobsNumber({ ctx, look, title }: HomeWidgetProps) {
  const { jobs, sites } = await activeJobCounts(ctx);
  return (
    <NumberWidget look={look} colour={1}>
      <HomeTile label={title} value={String(jobs)} foot={jobs ? `On ${plural(sites, "site")}` : "Start one with New job"} href="/sites" />
    </NumberWidget>
  );
}

export const homeWidgets: BlockHomeWidgets = {
  "projects.overview": Overview,
  "projects.onSiteNow": OnSiteNow,
  "projects.activeJobs": ActiveJobs,
  "projects.activeJobsNumber": ActiveJobsNumber,
};
