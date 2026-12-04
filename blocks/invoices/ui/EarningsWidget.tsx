// Home's "This week's earnings" widget (docs/home-widgets.md): payments
// that came in this week (part payments too), ex tax, against the Owner's weekly goal (Settings ›
// Widgets), with last week and the tax for a glance. Server component; only
// drawn for people with invoices.earnings.view.

import { can } from "@grid/core";
import { Icon, cn, type HomeWidgetProps } from "@grid/ui";
import { earningsSummary, expectedEarnings } from "../earnings";

/** "Mon 30 Nov". */
const dayWords = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString("en-AU", { ...options, timeZone: "UTC" });
  return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" })}`;
};

export async function EarningsWidget({ ctx, look, title, size, settings, companySettings }: HomeWidgetProps) {
  const showExpected = settings.showExpected !== false;
  const [summary, expected] = await Promise.all([earningsSummary(ctx), showExpected ? expectedEarnings(ctx) : null]);
  const { thisWeek, previousWeek } = summary;
  // Whole dollars: a rough guide from quotes, not accounting.
  const money = (cents: number) => new Intl.NumberFormat(summary.locale, { style: "currency", currency: summary.currency, maximumFractionDigits: 0 }).format(Math.round(cents / 100));
  const goal = typeof companySettings.weeklyEarningsGoal === "number" && companySettings.weeklyEarningsGoal > 0 ? companySettings.weeklyEarningsGoal : null;
  const share = goal ? thisWeek.exTaxCents / goal : null;
  const remaining = goal ? Math.max(0, goal - thisWeek.exTaxCents) : null;
  const change = previousWeek.exTaxCents ? (thisWeek.exTaxCents - previousWeek.exTaxCents) / previousWeek.exTaxCents : null;
  const canSetGoal = can(ctx, "home.widgets.manage");
  // The estimate: what this week's jobs could add if each is paid this week.
  const expectedCents = expected?.exTaxCents ?? 0;
  const possibleCents = thisWeek.exTaxCents + expectedCents;
  const expectedShare = goal && expectedCents ? Math.min(Math.max(0, 1 - (share ?? 0)), expectedCents / goal) : 0;
  const jobCount = expected?.jobs.length ?? 0;

  return (
    <section data-slot="widget" className={cn("flex h-full flex-col overflow-hidden bg-card", look === "soft" ? "rounded-[24px]" : "rounded-xl")}>
      <div className={cn("flex flex-col gap-1", look === "soft" ? "px-5 pt-4" : "px-4 pt-3 sm:px-6")}>
        <h2 className={cn("flex items-center gap-2 font-semibold tracking-tight", look === "soft" ? "text-xl" : "text-lg")}>
          <Icon name="dollar" className="size-5 text-success" /> {title}
        </h2>
        <p className="text-sm text-muted-foreground">
          {dayWords(thisWeek.firstDay)} – {dayWords(thisWeek.lastDay)} · payments in, ex {summary.taxName}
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
              <div className="flex h-full">
                <div className="h-full bg-success" style={{ width: `${Math.min(100, share * 100)}%` }} />
                {/* Expected: lighter, after what's paid, up to the goal. */}
                {expectedShare > 0 && <div className="h-full bg-success/35" style={{ width: `${expectedShare * 100}%` }} aria-hidden />}
              </div>
            </div>
            <div className="flex justify-between gap-3 text-sm">
              <span className="font-semibold text-success">{share >= 1 ? "Goal reached" : `${(share * 100).toFixed(1)}% of the goal`}</span>
              {remaining ? <span className="text-muted-foreground">{money(remaining)} to go</span> : null}
            </div>
            {expected && jobCount > 0 && share < 1 && (
              <p className="text-sm">
                <span className="mr-1.5 inline-block size-2.5 rounded-full bg-success/35 align-middle" aria-hidden />
                {possibleCents >= goal ? (
                  <>Could reach the goal if this week&apos;s jobs are paid this week{possibleCents > goal ? ` (${money(possibleCents - goal)} over)` : ""}.</>
                ) : (
                  <>Even if this week&apos;s jobs are all paid, {money(goal - possibleCents)} short of the goal.</>
                )}
              </p>
            )}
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
        {expected && jobCount > 0 && (
          <details className="group rounded-lg bg-muted/50 text-sm">
            <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 px-3 [&::-webkit-details-marker]:hidden">
              <span>
                <span className="font-semibold">Up to {money(possibleCents)}</span>
                <span className="text-muted-foreground">
                  {" "}
                  with {jobCount === 1 ? "this week's job" : `this week's ${jobCount} jobs`} · estimate
                </span>
              </span>
              <Icon name="chevron-down" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <ul className="flex flex-col border-t border-border/60 px-3 py-2">
              {expected.jobs.map((job) => (
                <li key={job.projectId} className="flex min-h-9 items-center justify-between gap-3">
                  <a href={`/jobs/${job.projectId}`} className="min-w-0 truncate hover:underline">
                    {job.name}
                  </a>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{job.from === "none" ? "No price yet" : `${money(job.exTaxCents)}${job.from === "quote" ? " quoted" : " owing"}`}</span>
                </li>
              ))}
            </ul>
            <p className="border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">
              Jobs with a confirmed visit this week, if each is paid this week: what&apos;s still owing on their invoices, else their accepted quotes, ex {summary.taxName}.
              {expected.unpriced > 0 && ` ${expected.unpriced === 1 ? "1 job has" : `${expected.unpriced} jobs have`} no price yet, so add nothing.`}
            </p>
          </details>
        )}
        <p className="text-sm text-muted-foreground">
          {thisWeek.paymentCount === 1 ? "1 payment" : `${thisWeek.paymentCount} payments`} this week
          {thisWeek.paymentCount ? ` on ${thisWeek.invoiceCount === 1 ? "1 invoice" : `${thisWeek.invoiceCount} invoices`}` : ""}.{" "}
          <a href="/invoices" className="font-semibold text-foreground hover:underline">
            Invoices
          </a>
        </p>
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
