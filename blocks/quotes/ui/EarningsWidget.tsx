// Home's "This week's earnings" widget (docs/home-widgets.md): accepted
// quotes of jobs finished this week, ex tax, against the Owner's weekly goal
// (Settings › Widgets), with last week and the tax for a glance. Server
// component; only drawn for people with quotes.earnings.view.

import { can } from "@grid/core";
import { Icon, cn, type HomeWidgetProps } from "@grid/ui";
import { earningsSummary } from "../earnings";

/** "Mon 30 Nov". */
const dayWords = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString("en-AU", { ...options, timeZone: "UTC" });
  return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" })}`;
};

export async function EarningsWidget({ ctx, look, title, size, companySettings }: HomeWidgetProps) {
  const summary = await earningsSummary(ctx);
  const { thisWeek, previousWeek } = summary;
  // Whole dollars: a rough guide from quotes, not accounting.
  const money = (cents: number) => new Intl.NumberFormat(summary.locale, { style: "currency", currency: summary.currency, maximumFractionDigits: 0 }).format(Math.round(cents / 100));
  const goal = typeof companySettings.weeklyEarningsGoal === "number" && companySettings.weeklyEarningsGoal > 0 ? companySettings.weeklyEarningsGoal : null;
  const share = goal ? thisWeek.exTaxCents / goal : null;
  const remaining = goal ? Math.max(0, goal - thisWeek.exTaxCents) : null;
  const change = previousWeek.exTaxCents ? (thisWeek.exTaxCents - previousWeek.exTaxCents) / previousWeek.exTaxCents : null;
  const canSetGoal = can(ctx, "home.widgets.manage");
  const missing = thisWeek.finishedWithoutQuote;

  return (
    <section data-slot="widget" className={cn("flex h-full flex-col overflow-hidden bg-card", look === "soft" ? "rounded-[24px]" : "rounded-xl")}>
      <div className={cn("flex flex-col gap-1", look === "soft" ? "px-5 pt-4" : "px-4 pt-3 sm:px-6")}>
        <h2 className={cn("flex items-center gap-2 font-semibold tracking-tight", look === "soft" ? "text-xl" : "text-lg")}>
          <Icon name="dollar" className="size-5 text-success" /> {title}
        </h2>
        <p className="text-sm text-muted-foreground">
          {dayWords(thisWeek.firstDay)} – {dayWords(thisWeek.lastDay)} · jobs finished, ex {summary.taxName}
        </p>
      </div>

      <div className={cn("flex flex-col gap-3", look === "soft" ? "px-5 py-4" : "px-4 py-4 sm:px-6")}>
        <p className="text-4xl font-bold tracking-tight text-success tabular-nums">{money(thisWeek.exTaxCents)}</p>
        {goal !== null && share !== null ? (
          <div className="flex flex-col gap-1.5">
            <div
              className="h-3 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Weekly goal"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.round(share * 100))}
            >
              <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, share * 100)}%` }} />
            </div>
            <div className="flex justify-between gap-3 text-sm">
              <span className="font-semibold text-success">{share >= 1 ? "Goal reached" : `${(share * 100).toFixed(1)}% of the goal`}</span>
              {remaining ? <span className="text-muted-foreground">{money(remaining)} to go</span> : null}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No weekly goal set.
            {canSetGoal && (
              <>
                {" "}
                <a href="/settings/widgets" className="font-semibold text-primary hover:underline">
                  Set one in Settings › Widgets
                </a>
              </>
            )}
          </p>
        )}
        {missing.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {missing.length === 1 ? "1 job" : `${missing.length} jobs`} finished with no accepted quote (counted as $0):{" "}
            {missing.slice(0, 3).map((job, index) => (
              <span key={job.id}>
                {index > 0 && ", "}
                <a href={`/jobs/${job.id}`} className="font-semibold text-foreground hover:underline">
                  {job.name}
                </a>
              </span>
            ))}
            {missing.length > 3 && ` and ${missing.length - 3} more`}.
          </p>
        )}
      </div>

      <dl className={cn("mt-auto grid grid-cols-3 divide-x border-t", size !== "normal" ? "text-base" : "text-sm")}>
        <div className="px-3 py-3 sm:px-4">
          <dt className="text-xs text-muted-foreground">Weekly goal</dt>
          <dd className="font-semibold tabular-nums">{goal ? money(goal) : "Not set"}</dd>
        </div>
        <div className="px-3 py-3 sm:px-4">
          <dt className="text-xs text-muted-foreground">Last week</dt>
          <dd className="font-semibold tabular-nums">
            {money(previousWeek.exTaxCents)}
            {change !== null && (
              <span className={cn("ml-1 text-xs", change >= 0 ? "text-success" : "text-destructive")}>
                {change >= 0 ? "↑" : "↓"}
                {Math.abs(Math.round(change * 100))}%
              </span>
            )}
          </dd>
        </div>
        <div className="px-3 py-3 sm:px-4">
          <dt className="text-xs text-muted-foreground">{summary.taxName} this week</dt>
          <dd className="font-semibold tabular-nums">{money(thisWeek.taxCents)}</dd>
        </div>
      </dl>
    </section>
  );
}
