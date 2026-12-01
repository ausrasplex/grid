// Scheduling pages and panels (docs/scheduling-block.md):
//   /schedule            the agenda and "To be booked"
//   /schedule/settings   Settings › You › Scheduling & time off (your own)
//   /schedule/defaults   the business's Settings › Scheduling (Booking defaults)
// Panels: the job page's Visits (job.visits, under the Details) and rows in Home's Needs attention; the Today widget on Home.
import { can, forbidden, notFound } from "@grid/core";
import { listMembers, myTimeOff } from "@grid/block-companies";
import { onSiteNow, type JobVisitsPanelProps } from "@grid/block-projects";
import { AttentionRow, WidgetCard, cn, type BlockHomeWidgets, type BlockPages, type BlockPanels, rowLines } from "@grid/ui";
import { agenda, businessSettings, getSettings, jobVisits, toBeBooked, today as todaysVisits } from "../service";
import { addDays, localDay } from "../times";
import { timeWords } from "../words";
import { JobVisits } from "./JobVisits";
import { Schedule } from "./Schedule";
import { BusinessSchedulingSettings, SchedulingSettings } from "./SchedulingSettings";
import { json, type AgendaDayJson, type LeaveJson, type ToBookJson, type VisitJson } from "./types";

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
    const [days, toBook] = await Promise.all([agenda(ctx, { from: today, to: addDays(today, 13) }), toBeBooked(ctx)]);
    return <Schedule initialDays={json<AgendaDayJson[]>(days)} toBook={json<ToBookJson[]>(toBook)} today={today} />;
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
                <a href={`/jobs/${visit.job.id}`} className={cn("flex min-h-touch-lg items-center gap-3 px-4 py-3 hover:bg-muted sm:px-6", visit.isTentative && "opacity-70")}>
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
};
