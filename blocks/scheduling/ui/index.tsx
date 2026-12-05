// Scheduling pages and panels (docs/scheduling-block.md):
//   /schedule            the agenda and "To be booked"
//   /schedule/settings   Settings › You › Scheduling & time off (your own)
//   /schedule/defaults   the business's Settings › Scheduling (Booking defaults)
// Panels: the job page's Visits (job.visits, under the Details) and rows in Home's Needs attention; the Today widget on Home.
import { can, forbidden, notFound } from "@grid/core";
import { listMembers, myTimeOff } from "@grid/block-companies";
import { onSiteNow, type JobVisitsPanelProps } from "@grid/block-projects";
import { AttentionRow, WidgetCard, cn, type HomeWidgetProps, type BlockHomeWidgets, type BlockPages, type BlockPanels, rowLines } from "@grid/ui";
import { agenda, businessSettings, getSettings, jobVisits, toBeBooked, today as todaysVisits } from "../service";
import { addDays, localDay, weekStart } from "../times";
import { timeWords } from "../words";
import { JobVisits } from "./JobVisits";
import { Schedule } from "./Schedule";
import { BusinessSchedulingSettings, SchedulingSettings } from "./SchedulingSettings";
import { json, type AgendaDayJson, type LeaveJson, type ToBookJson, type VisitJson, type WeekSettingsJson } from "./types";

export const pages: BlockPages = {
  settings: async ({ ctx, params: [extra] }) => {
    if (!can(ctx, "scheduling.view") || extra) throw notFound("Page not found");
    const today = localDay(new Date());
    const [settings, timeOff] = await Promise.all([getSettings(ctx), myTimeOff(ctx, today)]);
    return <SchedulingSettings mine={settings.mine} timeOff={json<LeaveJson[]>(timeOff)} today={today} />;
  },
  defaults: async ({ ctx, params: [extra] }) => {
    if (extra) throw notFound("Page not found");
    if (!can(ctx, "scheduling.settings")) throw forbidden("You don't have permission to change the booking defaults.");
    return <BusinessSchedulingSettings business={await businessSettings(ctx.companyId!)} />;
  },
  "": async ({ ctx, params: [first] }) => {
    if (!can(ctx, "scheduling.view") || first) throw notFound("Page not found");
    const today = localDay(new Date());
    const [days, toBook, settings] = await Promise.all([agenda(ctx, { from: today, to: addDays(today, 13) }), toBeBooked(ctx), getSettings(ctx)]);
    const weekSettings: WeekSettingsJson = {
      dayStartsAt: settings.business.dayStartsAt,
      dayEndsAt: settings.business.dayEndsAt,
      defaultVisitLengthMinutes: settings.business.defaultVisitLengthMinutes,
      dailyVisitWarningLimit: settings.mine.dailyVisitWarningLimit,
      userId: ctx.userId,
      canBook: can(ctx, "scheduling.visits.book"),
      timeZone: settings.timeZone,
    };
    return <Schedule initialDays={json<AgendaDayJson[]>(days)} toBook={json<ToBookJson[]>(toBook)} today={today} weekSettings={weekSettings} />;
  },
};

export const panels: BlockPanels = {
  // The job's visits. Not on a quote's job (it isn't work yet).
  // Right under the job's Details (docs/stage-2-projects.md "Job page layout").
  "job.visits": async (props) => {
    const { ctx, job } = props as typeof props & JobVisitsPanelProps;
    if (!can(ctx, "scheduling.view") || job.status === "QUOTING" || job.status === "NOT_WON") return null;
    const [visits, settings] = await Promise.all([jobVisits(ctx, job.id), businessSettings(ctx.companyId!)]);
    const readOnly = job.archived || job.status === "COMPLETED";
    // A finished job with nothing booked: nothing to say.
    if (readOnly && !visits.length) return null;
    return (
      <JobVisits
        jobId={job.id}
        jobName={job.name}
        initial={json<VisitJson[]>(visits)}
        today={localDay(new Date())}
        defaultLengthMinutes={settings.defaultVisitLengthMinutes}
        canBook={can(ctx, "scheduling.visits.book")}
        canComplete={can(ctx, "projects.complete")}
        canDelete={can(ctx, "scheduling.visits.delete")}
        readOnly={readOnly}
      />
    );
  },
  // Home's Needs attention widget: visits still tentative this week, and won jobs with nothing booked.
  // (Its three tiles are already taken by jobs, quotes and tickets.)
  "home.attention": async ({ ctx }) => {
    if (!ctx.companyId || !can(ctx, "scheduling.view")) return null;
    const today = localDay(new Date());
    const [week, toBook] = await Promise.all([agenda(ctx, { from: today, to: addDays(today, 6) }), toBeBooked(ctx)]);
    const seen = new Set<string>();
    const tentative = week.flatMap((day) => day.visits).filter((visit) => visit.isTentative && visit.status === "BOOKED" && !seen.has(visit.id) && seen.add(visit.id));
    if (!tentative.length && !toBook.length) return null;
    return (
      <>
        {tentative.map((visit) => (
          <AttentionRow
            key={visit.id}
            title={`Not confirmed: ${visit.job.name}`}
            badge="Tentative"
            tone="warning"
            description={`${visit.when}. Confirm it on the job once it's locked in.`}
            href={`/jobs/${visit.job.id}`}
          />
        ))}
        {toBook.length > 0 && (
          <AttentionRow
            title={`${toBook.length} job${toBook.length === 1 ? "" : "s"} to be booked`}
            badge="To book"
            description="Won, with no visit booked."
            href="/schedule?show=tobook"
          />
        )}
      </>
    );
  },
};

// Home widgets (docs/home-widgets.md).
export const homeWidgets: BlockHomeWidgets = {
  // Today's visits still to do: your own, or everyone's (with who each is for) for people who may see the
  // whole business's day (Owner, Foreman). With nothing on right now and On site now on this Home, the
  // day's greeting is the heading instead of "Today" (docs/stage-2-projects.md "On site now").
  "scheduling.today": async ({ ctx, look, title, widgetKeysOnHome }) => {
    const seesEveryone = can(ctx, "scheduling.everyone.view");
    const [today, now] = await Promise.all([todaysVisits(ctx), widgetKeysOnHome.has("projects.onSiteNow") ? onSiteNow(ctx) : Promise.resolve(null)]);
    const open = today.visits.filter((visit) => visit.status === "BOOKED" && (seesEveryone || !visit.assignedUserId || visit.assignedUserId === ctx.userId));
    // Who each visit is for, when it's not all yours (never while solo: they're all yours).
    const showWho = seesEveryone && !ctx.solo;
    const firstNames = showWho ? new Map((await listMembers(ctx)).map((member) => [member.user.id, member.user.name.split(" ")[0] ?? member.user.name])) : null;
    const whoFor = (assignedUserId: string | null) => (!firstNames || !assignedUserId ? null : assignedUserId === ctx.userId ? "You" : (firstNames.get(assignedUserId) ?? "Someone else"));
    const greeting = now?.state === "free" ? now.greeting : null;
    const count = open.length ? `${open.length} visit${open.length === 1 ? "" : "s"} booked` : undefined;
    return (
      <WidgetCard
        look={look}
        title={greeting?.title ?? title}
        subtitle={greeting?.message ?? count}
        href="/schedule"
        linkLabel="Schedule"
        empty={open.length || greeting ? null : "No visits today."}
      >
        {open.length ? (
          <ul className={rowLines}>
            {open.map((visit) => (
              <li key={visit.id}>
                <a href={`/jobs/${visit.job.id}`} className={cn("flex min-h-touch-lg items-center gap-3 px-4 py-3 hover:bg-hover sm:px-6", visit.isTentative && "opacity-70")}>
                  <span className="w-16 shrink-0 text-sm font-semibold tabular-nums">{visit.isAllDay ? "All day" : timeWords(visit.startTime)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">{visit.job.name}</span>
                    <span className="truncate text-sm text-muted-foreground">{[visit.label, visit.job.suburb, visit.isTentative ? "Tentative" : null].filter(Boolean).join(" · ") || "Visit"}</span>
                  </span>
                  {whoFor(visit.assignedUserId) && (
                    <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{whoFor(visit.assignedUserId)}</span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <div className="pb-2" />
        )}
      </WidgetCard>
    );
  },
  "scheduling.thisWeek": ThisWeek,
};

const AWAY_WORDS = { WHOLE: "Away", MORNING: "Away morning", AFTERNOON: "Away afternoon", HOURS: "Away some hours" } as const;

/**
 * This week, Monday to Sunday: each day's visits (yours, or everyone's for
 * people who may see the whole business's day) and your time away. Wide:
 * (or full width): seven columns from tablet up, a list of days on phones. Normal: the list.
 */
async function ThisWeek({ ctx, look, title, size }: HomeWidgetProps) {
  const today = localDay(new Date());
  const monday = weekStart(today);
  const days = await agenda(ctx, { from: monday, to: addDays(monday, 6) });
  const seesEveryone = can(ctx, "scheduling.everyone.view");
  const showWho = seesEveryone && !ctx.solo;
  const firstNames = showWho ? new Map((await listMembers(ctx)).map((member) => [member.user.id, member.user.name.split(" ")[0] ?? member.user.name])) : null;
  const whoFor = (assignedUserId: string | null) => (!firstNames || !assignedUserId ? null : assignedUserId === ctx.userId ? "You" : (firstNames.get(assignedUserId) ?? "Someone else"));
  const week = days.map((entry) => ({
    ...entry,
    visits: entry.visits.filter((visit) => seesEveryone || !visit.assignedUserId || visit.assignedUserId === ctx.userId),
  }));
  const visitCount = week.reduce((sum, entry) => sum + entry.visits.filter((visit) => visit.status !== "CANCELLED").length, 0);
  const dayName = (day: string, style: "short" | "long") => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: style, timeZone: "UTC" });
  const dateOf = (day: string) => Number(day.slice(8));
  const range = `${dayName(monday, "short")} ${dateOf(monday)} – ${dayName(addDays(monday, 6), "short")} ${new Date(`${addDays(monday, 6)}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" })}`;
  const visitWords = (visit: (typeof week)[number]["visits"][number]) => [visit.label, visit.job.name].filter(Boolean).join(" – ");
  const visitTime = (visit: (typeof week)[number]["visits"][number]) => (visit.isAllDay ? "All day" : timeWords(visit.startTime));

  const columns = (
    <div className="hidden grid-cols-7 gap-1.5 px-3 pb-3 sm:grid">
      {week.map((entry) => (
        <div key={entry.day} className={cn("flex min-h-36 min-w-0 flex-col gap-1.5 rounded-lg bg-muted/40 p-2", entry.day === today && "ring-2 ring-primary")}>
          <div className="text-center">
            <p className="text-xs font-semibold text-muted-foreground uppercase">{dayName(entry.day, "short")}</p>
            <p className="text-lg leading-tight font-bold">{dateOf(entry.day)}</p>
          </div>
          {entry.away && <span className="rounded bg-warning/20 px-1.5 py-0.5 text-center text-xs font-semibold">{AWAY_WORDS[entry.away.part]}</span>}
          {entry.visits.map((visit) => (
            <a
              key={`${visit.id}-${entry.day}`}
              href={`/jobs/${visit.job.id}`}
              className={cn("block min-w-0 rounded px-1 py-0.5 text-xs hover:bg-muted", (visit.isTentative || visit.status === "DONE") && "opacity-60")}
              title={visitWords(visit)}
            >
              <span className="font-semibold tabular-nums">{visit.status === "DONE" ? "✓ " : ""}{visitTime(visit)}</span>
              <span className="line-clamp-2 break-words">{visitWords(visit)}</span>
              {whoFor(visit.assignedUserId) && <span className="text-muted-foreground">{whoFor(visit.assignedUserId)}</span>}
            </a>
          ))}
        </div>
      ))}
    </div>
  );

  const list = (
    <ul className={cn(rowLines, size !== "normal" && "sm:hidden")}>
      {week.map((entry) => (
        <li key={entry.day} className={cn("flex gap-3 px-4 py-2.5 sm:px-6", entry.day < today && "opacity-60")}>
          <div className={cn("w-12 shrink-0", entry.day === today && "text-primary")}>
            <p className="text-xs font-semibold uppercase">{dayName(entry.day, "short")}</p>
            <p className="text-lg leading-tight font-bold">{dateOf(entry.day)}</p>
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
            {entry.away && <span className="w-fit rounded bg-warning/20 px-1.5 py-0.5 text-xs font-semibold">{AWAY_WORDS[entry.away.part]}</span>}
            {entry.visits.map((visit) => (
              <a key={`${visit.id}-${entry.day}`} href={`/jobs/${visit.job.id}`} className={cn("flex min-w-0 gap-2 text-sm hover:underline", (visit.isTentative || visit.status === "DONE") && "opacity-60")}>
                <span className="w-16 shrink-0 font-semibold tabular-nums">{visit.status === "DONE" ? "✓ " : ""}{visitTime(visit)}</span>
                <span className="min-w-0 flex-1 truncate">{visitWords(visit)}</span>
                {whoFor(visit.assignedUserId) && <span className="shrink-0 text-xs text-muted-foreground">{whoFor(visit.assignedUserId)}</span>}
              </a>
            ))}
            {!entry.away && !entry.visits.length && <span className="text-sm text-muted-foreground">Nothing booked</span>}
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <WidgetCard look={look} title={title} subtitle={`${range} · ${visitCount ? `${visitCount} visit${visitCount === 1 ? "" : "s"}` : "nothing booked"}`} href="/schedule" linkLabel="Schedule">
      {size !== "normal" && columns}
      {list}
    </WidgetCard>
  );
}

