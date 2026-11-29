// Jobs' widgets on Home (docs/home-widgets.md): Overview (the Soft look's
// hero card), On site now, Active jobs and the Active jobs number.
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
  const onSiteLink = now ? (
    <a href={now.href} className="mt-3 inline-flex min-h-touch items-center gap-1 text-sm font-semibold opacity-90 hover:opacity-100">
      On site now: {now.job?.name ?? now.site.name}
      {now.levelName ? ` · ${now.levelName}` : ""} <Icon name="chevron-right" className="size-4" />
    </a>
  ) : showOnSite ? (
    <p className="mt-3 text-sm opacity-80">{canStart ? "Start a job with New job, then everything builds up from the site." : "Jobs you're on show here."}</p>
  ) : null;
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

async function OnSiteNow({ ctx, look, title }: HomeWidgetProps) {
  const now = await onSiteNow(ctx);
  if (now) {
    return (
      <a
        data-slot="widget"
        href={now.href}
        className={cn("flex h-full flex-col bg-accent p-4 text-accent-foreground transition-opacity hover:opacity-90 sm:p-5", look === "soft" ? "rounded-[24px]" : "rounded-xl")}
      >
        <span className="text-xs font-semibold tracking-wide uppercase opacity-80">{title}</span>
        <span className="mt-1 block text-xl font-bold">{now.job?.name ?? now.site.name}</span>
        <span className="mt-0.5 block text-sm opacity-90">
          {[now.job ? now.site.name : now.site.address !== now.site.name ? now.site.address : null, now.levelName].filter(Boolean).join(" · ")}
        </span>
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
  return <WidgetCard look={look} title={title} empty="Not on a site right now. Open a job and it shows here, so you can carry on where you left off." />;
}

async function ActiveJobs({ ctx, look, title, size }: HomeWidgetProps) {
  const [jobs, counts] = await Promise.all([myActiveJobs(ctx, size === "wide" ? 8 : 6), activeJobCounts(ctx)]);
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
