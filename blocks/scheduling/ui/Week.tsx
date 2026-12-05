"use client";

// The Schedule's Week (docs/scheduling-block.md "Week view"): Monday to
// Sunday. From tablets up it's a grid sized by the business's working day,
// with all-day visits along the top; drag a visit to another day or time to
// move it (the same warnings as the booking sheet, with Move anyway). Phones
// get the seven days as a list. Tapping a visit opens Change visit. Each day
// shows Full or Over against your busy day warning, your time off shaded,
// and a ⋯ menu with Block out this day.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, ChevronLeft, ChevronRight, MoreHorizontal, Plane, TriangleAlert } from "lucide-react";
import { Alert, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Section, Sheet, SheetContent, api, cn, rowLines, useAction } from "@grid/ui";
import { timeWords } from "../words";
import { TimeOffSheet } from "./SchedulingSettings";
import type { AgendaDayJson, AgendaVisitJson, LeaveJson, VisitJson, WeekSettingsJson } from "./types";
import { VisitSheet, type Warning } from "./VisitSheet";

/** Pixels for each minute in the grid: an hour is 60px tall. */
const PIXELS_PER_MINUTE = 1;
/** Moves snap to a quarter hour. */
const SNAP_MINUTES = 15;
/** How far the pointer moves before a press becomes a drag. */
const DRAG_THRESHOLD = 5;

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const daysApart = (first: string, second: string) => Math.round((Date.parse(`${second}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000);
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const dateWords = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", {
    ...options,
    timeZone: "UTC",
  });
const hourWords = (minutes: number) => {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12} ${hour < 12 ? "am" : "pm"}`;
};

const AWAY_WORDS = {
  WHOLE: "Away",
  MORNING: "Away morning",
  AFTERNOON: "Away afternoon",
  HOURS: "Away some hours",
} as const;

/** Where a visit is being moved to, shown there until it's saved (or put back). */
interface Placement {
  visitId: string;
  day: string;
  /** Timed: the new start, in minutes after midnight. */
  startMinutes: number | null;
}

interface Drag {
  visit: AgendaVisitJson;
  pointerId: number;
  startX: number;
  startY: number;
  /** The day the visit was grabbed on (a multi-day visit shows on each of its days). */
  grabbedDay: string;
  /** Timed: minutes between the visit's start and where it was grabbed. */
  grabOffsetMinutes: number;
  started: boolean;
  target: Placement;
}

/** The moved visit's body for PUT /visits/:id (everything else stays as it was). */
function movedBody(visit: AgendaVisitJson, placement: Placement, isWarningAcknowledged: boolean) {
  const base = {
    day: placement.day,
    isTentative: visit.isTentative,
    label: visit.label,
    notes: visit.notes,
    isWarningAcknowledged,
  };
  if (visit.isAllDay)
    return {
      ...base,
      isAllDay: true,
      lastDay: addDays(visit.lastDay, daysApart(visit.day, placement.day)),
    };
  const length = minutesOf(visit.endTime) - minutesOf(visit.startTime);
  const start = placement.startMinutes ?? minutesOf(visit.startTime);
  return {
    ...base,
    isAllDay: false,
    startTime: timeOf(start),
    endTime: timeOf(Math.min(start + length, 24 * 60 - 1)),
  };
}

/** Side by side when timed visits overlap: each visit's lane and how many lanes its group needs. */
function lanesFor(visits: { id: string; start: number; end: number }[]) {
  const sorted = [...visits].sort((first, second) => first.start - second.start || second.end - first.end);
  const result = new Map<string, { lane: number; lanes: number }>();
  let group: { id: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -1;
  const closeGroup = () => {
    for (const entry of group) result.set(entry.id, { lane: entry.lane, lanes: laneEnds.length });
    group = [];
    laneEnds = [];
  };
  for (const visit of sorted) {
    if (visit.start >= groupEnd) closeGroup();
    let lane = laneEnds.findIndex((end) => end <= visit.start);
    if (lane === -1) lane = laneEnds.push(visit.end) - 1;
    else laneEnds[lane] = visit.end;
    group.push({ id: visit.id, lane });
    groupEnd = Math.max(groupEnd, visit.end);
  }
  closeGroup();
  return result;
}

/** Now in the business's timezone: the day and minutes after midnight. */
function nowIn(timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function Week({ today, settings }: { today: string; settings: WeekSettingsJson }) {
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [days, setDays] = useState<AgendaDayJson[] | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [warnings, setWarnings] = useState<{
    visit: AgendaVisitJson;
    placement: Placement;
    list: Warning[];
  } | null>(null);
  const [changing, setChanging] = useState<AgendaVisitJson | null>(null);
  const [timeOff, setTimeOff] = useState<{
    entry: LeaveJson | null;
    day: string;
  } | null>(null);
  const loading = useAction();
  const moving = useAction();

  const load = useCallback(
    (week: string) =>
      loading.run(async () => {
        setDays(await api<AgendaDayJson[]>(`/scheduling/agenda?from=${week}&to=${addDays(week, 6)}`));
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => void load(monday), [load, monday]);

  const move = (visit: AgendaVisitJson, target: Placement, isWarningAcknowledged: boolean) =>
    moving.run(async () => {
      setPlacement(target);
      try {
        const result = await api<{ saved: true; visit: VisitJson } | { saved: false; warnings: Warning[] }>(`/scheduling/visits/${visit.id}`, {
          method: "PUT",
          body: movedBody(visit, target, isWarningAcknowledged),
        });
        if (!result.saved)
          return setWarnings({
            visit,
            placement: target,
            list: result.warnings,
          });
        setWarnings(null);
        await load(monday);
        setPlacement(null);
      } catch (error) {
        setPlacement(null);
        throw error;
      }
    });

  const putBack = () => {
    setWarnings(null);
    setPlacement(null);
  };

  const openVisit = (visit: AgendaVisitJson) => {
    if (settings.canBook && visit.status === "BOOKED") setChanging(visit);
    else window.location.href = `/jobs/${visit.job.id}`;
  };

  const sunday = addDays(monday, 6);
  // "Mon 7 – Sun 13 Dec 2026" (en-AU puts a comma after the weekday, so the parts are put together here).
  const range = `${dateWords(monday, { weekday: "short" })} ${Number(monday.slice(8))} – ${dateWords(sunday, { weekday: "short" })} ${dateWords(sunday, { day: "numeric", month: "short", year: "numeric" })}`;
  const thisMonday = mondayOf(today);
  const seenVisits = new Set<string>();
  const visitCount = (days ?? []).flatMap((entry) => entry.visits).filter((visit) => !seenVisits.has(visit.id) && seenVisits.add(visit.id)).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Last week" onClick={() => setMonday(addDays(monday, -7))}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}>
          <ChevronRight />
        </Button>
        <div className="flex min-w-0 flex-1 flex-col px-1">
          <span className="font-semibold">{range}</span>
          <span className="text-sm text-muted-foreground">{days ? (visitCount ? `${visitCount} visit${visitCount === 1 ? "" : "s"}` : "Nothing booked") : "Loading…"}</span>
        </div>
        {monday !== thisMonday && (
          <Button variant="outline" onClick={() => setMonday(thisMonday)}>
            This week
          </Button>
        )}
      </div>
      <Alert variant="error">{loading.error ?? moving.error}</Alert>
      {days && (
        <>
          <WeekGrid
            days={days}
            today={today}
            settings={settings}
            placement={placement}
            onMove={(visit, target) => void move(visit, target, false)}
            onOpen={openVisit}
            onTimeOff={(day, entry) => setTimeOff({ day, entry })}
          />
          <WeekList days={days} today={today} settings={settings} onOpen={openVisit} onTimeOff={(day, entry) => setTimeOff({ day, entry })} />
        </>
      )}

      {warnings && (
        <Sheet open onOpenChange={(open) => !open && putBack()}>
          <SheetContent
            desktop="dialog"
            title="Move anyway?"
            description={[warnings.visit.label, warnings.visit.job.name].filter(Boolean).join(" – ")}
            footer={
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={putBack}>
                  Put it back
                </Button>
                <Button className="flex-1" disabled={moving.busy} onClick={() => void move(warnings.visit, warnings.placement, true)}>
                  {moving.busy ? "Moving…" : "Move anyway"}
                </Button>
              </div>
            }
          >
            <div role="alert" className="mx-2 mb-2 flex flex-col gap-2 rounded-lg bg-warning/15 p-3">
              {warnings.list.map((warning) => (
                <p key={warning.message} className="flex items-start gap-2 text-sm font-semibold">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {warning.message}
                </p>
              ))}
            </div>
          </SheetContent>
        </Sheet>
      )}

      {changing && (
        <VisitSheet
          open
          onOpenChange={(open) => !open && setChanging(null)}
          jobId={changing.job.id}
          jobName={changing.job.name}
          jobHref={`/jobs/${changing.job.id}`}
          visit={changing}
          today={today}
          defaultLengthMinutes={settings.defaultVisitLengthMinutes}
          onSaved={() => void load(monday)}
        />
      )}

      {timeOff && <TimeOffSheet entry={timeOff.entry} today={today} firstDay={timeOff.day} onClose={() => setTimeOff(null)} onSaved={() => void load(monday)} onDeleted={() => void load(monday)} />}
    </div>
  );
}

/** Your time off on a day, as the time off sheet wants it. */
function leaveOf(away: NonNullable<AgendaDayJson["away"]>): LeaveJson {
  return {
    id: away.id,
    type: away.typeKey,
    startsOn: away.startsOn,
    endsOn: away.endsOn,
    firstDayPart: away.firstDayPart,
    lastDayPart: away.lastDayPart,
    note: away.note,
    status: "APPROVED",
  };
}

/** How many of your own visits a day has, and Full or Over against your busy day warning. */
function dayLoad(entry: AgendaDayJson, settings: WeekSettingsJson) {
  const count = entry.visits.filter((visit) => !visit.assignedUserId || visit.assignedUserId === settings.userId).length;
  const limit = settings.dailyVisitWarningLimit;
  const marker = limit && count > limit ? ("Over" as const) : limit && count === limit ? ("Full" as const) : null;
  return { count, marker, limit };
}

function LoadChip({ marker, count, limit }: ReturnType<typeof dayLoad>) {
  if (!marker) return null;
  return (
    <span
      title={`${count} visits (your busy day warning is ${limit})`}
      className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", marker === "Over" ? "bg-destructive/20 text-destructive" : "bg-warning/20")}
    >
      {marker}
    </span>
  );
}

function DayMenu({ entry, label, onTimeOff }: { entry: AgendaDayJson; label: string; onTimeOff: (day: string, entry: LeaveJson | null) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Options for ${label}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {entry.away ? (
          <DropdownMenuItem onSelect={() => onTimeOff(entry.day, leaveOf(entry.away!))}>
            <Plane /> Change time off
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onTimeOff(entry.day, null)}>
            <Plane /> Block out this day
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const visitTitle = (visit: AgendaVisitJson) => [visit.label, visit.job.name].filter(Boolean).join(" – ");

/** Tablets and computers: seven columns, all-day visits along the top, timed ones in the working day. */
function WeekGrid({
  days,
  today,
  settings,
  placement,
  onMove,
  onOpen,
  onTimeOff,
}: {
  days: AgendaDayJson[];
  today: string;
  settings: WeekSettingsJson;
  placement: Placement | null;
  onMove: (visit: AgendaVisitJson, target: Placement) => void;
  onOpen: (visit: AgendaVisitJson) => void;
  onTimeOff: (day: string, entry: LeaveJson | null) => void;
}) {
  const timedRef = useRef<HTMLDivElement>(null);
  const allDayRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const justDragged = useRef(false);
  const [now, setNow] = useState(() => nowIn(settings.timeZone));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(nowIn(settings.timeZone)), 60_000);
    return () => window.clearInterval(timer);
  }, [settings.timeZone]);

  // The grid runs over the working day, stretched to fit any visit outside it, on whole hours.
  const timedVisits = days.flatMap((entry) => entry.visits.filter((visit) => !visit.isAllDay));
  const earliest = Math.min(minutesOf(settings.dayStartsAt), ...timedVisits.map((visit) => minutesOf(visit.startTime)));
  const latest = Math.max(minutesOf(settings.dayEndsAt), ...timedVisits.map((visit) => minutesOf(visit.endTime)));
  const rangeStart = Math.floor(earliest / 60) * 60;
  const rangeEnd = Math.min(Math.ceil(latest / 60) * 60, 24 * 60);
  const height = (rangeEnd - rangeStart) * PIXELS_PER_MINUTE;
  const hours: number[] = [];
  for (let minutes = rangeStart; minutes < rangeEnd; minutes += 60) hours.push(minutes);

  const dayAt = (element: HTMLElement | null, x: number) => {
    if (!element) return null;
    const box = element.getBoundingClientRect();
    const index = Math.floor(((x - box.left) / box.width) * 7);
    return days[Math.max(0, Math.min(6, index))]!.day;
  };

  const canDrag = (visit: AgendaVisitJson) => settings.canBook && visit.status === "BOOKED";

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>, visit: AgendaVisitJson, day: string) => {
    if (!canDrag(visit) || event.button !== 0) return;
    let grabOffsetMinutes = 0;
    if (!visit.isAllDay && timedRef.current) {
      const top = timedRef.current.getBoundingClientRect().top;
      grabOffsetMinutes = (event.clientY - top) / PIXELS_PER_MINUTE + rangeStart - minutesOf(visit.startTime);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      visit,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabbedDay: day,
      grabOffsetMinutes,
      started: false,
      target: {
        visitId: visit.id,
        day: visit.day,
        startMinutes: visit.isAllDay ? null : minutesOf(visit.startTime),
      },
    });
  };

  const followDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const started = drag.started || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > DRAG_THRESHOLD;
    if (!started) return;
    const visit = drag.visit;
    let target: Placement;
    if (visit.isAllDay) {
      const overDay = dayAt(allDayRef.current, event.clientX) ?? drag.grabbedDay;
      target = {
        visitId: visit.id,
        day: addDays(visit.day, daysApart(drag.grabbedDay, overDay)),
        startMinutes: null,
      };
    } else {
      const overDay = dayAt(timedRef.current, event.clientX) ?? visit.day;
      const top = timedRef.current?.getBoundingClientRect().top ?? 0;
      const length = minutesOf(visit.endTime) - minutesOf(visit.startTime);
      const raw = (event.clientY - top) / PIXELS_PER_MINUTE + rangeStart - drag.grabOffsetMinutes;
      const snapped = Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES;
      const startMinutes = Math.max(rangeStart, Math.min(snapped, rangeEnd - Math.min(length, rangeEnd - rangeStart)));
      target = { visitId: visit.id, day: overDay, startMinutes };
    }
    setDrag({ ...drag, started: true, target });
  };

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    setDrag(null);
    if (!drag.started) return;
    justDragged.current = true;
    const { visit, target } = drag;
    const unchanged = target.day === visit.day && (visit.isAllDay || target.startMinutes === minutesOf(visit.startTime));
    if (!unchanged) onMove(visit, target);
  };

  const click = (visit: AgendaVisitJson) => {
    // A drag ends with a click on the same card: that isn't a tap.
    if (justDragged.current) {
      justDragged.current = false;
      return;
    }
    onOpen(visit);
  };

  // Where each visit shows: moved ones where they're going, while dragging or saving.
  const shownPlacement = drag?.started ? drag.target : placement;
  const placedDay = (visit: AgendaVisitJson) => (shownPlacement?.visitId === visit.id ? shownPlacement.day : visit.day);
  const placedStart = (visit: AgendaVisitJson) => (shownPlacement?.visitId === visit.id && shownPlacement.startMinutes !== null ? shownPlacement.startMinutes : minutesOf(visit.startTime));

  // All-day visits by the days they cover, after a move.
  const allDayOn = (day: string) => {
    const seen = new Set<string>();
    return days
      .flatMap((entry) => entry.visits)
      .filter((visit) => visit.isAllDay && !seen.has(visit.id) && seen.add(visit.id))
      .filter((visit) => {
        const first = placedDay(visit);
        const last = addDays(visit.lastDay, daysApart(visit.day, first));
        return day >= first && day <= last;
      });
  };
  const timedOn = (day: string) => {
    const seen = new Set<string>();
    return timedVisits.filter((visit) => placedDay(visit) === day && !seen.has(visit.id) && seen.add(visit.id));
  };
  const anyAllDay = days.some((entry) => allDayOn(entry.day).length);
  const visitHandlers = (visit: AgendaVisitJson, day: string) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => startDrag(event, visit, day),
    onPointerMove: followDrag,
    onPointerUp: endDrag,
    onPointerCancel: () => setDrag(null),
    onClick: () => click(visit),
  });
  const isMoving = (visit: AgendaVisitJson) => shownPlacement?.visitId === visit.id;

  return (
    <div className="hidden md:block">
      <Section flush>
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
          {/* Day headings */}
          <div />
          {days.map((entry) => {
            const load = dayLoad(entry, settings);
            const label = dateWords(entry.day, {
              weekday: "long",
              day: "numeric",
              month: "long",
            });
            return (
              <div key={entry.day} className={cn("flex min-w-0 items-start gap-1 border-l px-2 pt-2 pb-1", entry.day < today && "text-muted-foreground")}>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-xs font-semibold uppercase">{dateWords(entry.day, { weekday: "short" })}</span>
                  <span className={cn("flex size-8 items-center justify-center rounded-full text-lg leading-none font-bold", entry.day === today && "bg-primary text-primary-foreground")}>
                    {Number(entry.day.slice(8))}
                  </span>
                  <span className="flex min-h-6 flex-wrap items-center gap-1">
                    <LoadChip {...load} />
                    {entry.away && (
                      // Just "Away": the shading below shows which part of the day.
                      <span title={AWAY_WORDS[entry.away.part]} className="rounded bg-warning/20 px-1.5 py-0.5 text-xs font-semibold">
                        Away
                      </span>
                    )}
                  </span>
                </div>
                <DayMenu entry={entry} label={label} onTimeOff={onTimeOff} />
              </div>
            );
          })}

          {/* All day */}
          {anyAllDay && (
            <>
              <div className="border-t px-1 py-2 text-right text-xs text-muted-foreground">All day</div>
              <div ref={allDayRef} className="col-span-7 grid grid-cols-7 border-t">
                {days.map((entry) => (
                  <div key={entry.day} className={cn("flex min-w-0 flex-col gap-1 border-l p-1", entry.away?.part === "WHOLE" && "bg-warning/10")}>
                    {allDayOn(entry.day).map((visit) => (
                      <button
                        key={visit.id}
                        type="button"
                        title={visitTitle(visit)}
                        {...visitHandlers(visit, entry.day)}
                        className={cn(
                          "min-h-8 truncate rounded-md border-l-4 border-primary bg-muted px-2 text-left text-xs font-semibold hover:bg-hover",
                          canDrag(visit) && "cursor-grab touch-none active:cursor-grabbing",
                          visit.isTentative && "border border-l-4 border-dashed opacity-70",
                          visit.status === "DONE" && "opacity-50",
                          isMoving(visit) && "ring-2 ring-primary",
                        )}
                      >
                        {visit.status === "DONE" && <Check className="mr-1 inline size-3" aria-hidden />}
                        {visitTitle(visit)}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}
          {!anyAllDay && <div ref={allDayRef} className="hidden" />}

          {/* The working day */}
          <div className="relative border-t" style={{ height }}>
            {hours.map((minutes) => (
              <span
                key={minutes}
                className={cn("absolute right-2 text-xs text-muted-foreground tabular-nums", minutes === rangeStart ? "translate-y-1" : "-translate-y-1/2")}
                style={{ top: (minutes - rangeStart) * PIXELS_PER_MINUTE }}
              >
                {hourWords(minutes)}
              </span>
            ))}
          </div>
          <div ref={timedRef} className="relative col-span-7 grid grid-cols-7 border-t" style={{ height }}>
            {days.map((entry) => {
              const visits = timedOn(entry.day);
              const lanes = lanesFor(
                visits.map((visit) => ({
                  id: visit.id,
                  start: placedStart(visit),
                  end: placedStart(visit) + minutesOf(visit.endTime) - minutesOf(visit.startTime),
                })),
              );
              const awayPart = entry.away?.part;
              const midday = Math.max(rangeStart, Math.min(12 * 60, rangeEnd));
              const awayFrom = awayPart === "WHOLE" ? rangeStart : awayPart === "AFTERNOON" ? midday : awayPart === "MORNING" ? rangeStart : null;
              const awayTo = awayPart === "WHOLE" ? rangeEnd : awayPart === "AFTERNOON" ? rangeEnd : awayPart === "MORNING" ? midday : null;
              return (
                <div key={entry.day} className={cn("relative border-l", entry.day < today && "bg-muted/20")}>
                  {hours.slice(1).map((minutes) => (
                    <div
                      key={minutes}
                      className="absolute inset-x-0 border-t border-border/50"
                      style={{
                        top: (minutes - rangeStart) * PIXELS_PER_MINUTE,
                      }}
                    />
                  ))}
                  {awayFrom !== null && awayTo !== null && (
                    <div
                      className="absolute inset-x-0 flex items-start justify-center bg-warning/10 pt-1 text-xs font-semibold text-muted-foreground"
                      style={{
                        top: (awayFrom - rangeStart) * PIXELS_PER_MINUTE,
                        height: (awayTo - awayFrom) * PIXELS_PER_MINUTE,
                      }}
                    >
                      {AWAY_WORDS[awayPart!]}
                    </div>
                  )}
                  {entry.day === now.day && now.minutes >= rangeStart && now.minutes <= rangeEnd && (
                    <div
                      className="absolute inset-x-0 z-10 h-0.5 bg-primary"
                      style={{
                        top: (now.minutes - rangeStart) * PIXELS_PER_MINUTE,
                      }}
                      aria-hidden
                    />
                  )}
                  {visits.map((visit) => {
                    const start = placedStart(visit);
                    const length = minutesOf(visit.endTime) - minutesOf(visit.startTime);
                    const { lane, lanes: laneCount } = lanes.get(visit.id) ?? {
                      lane: 0,
                      lanes: 1,
                    };
                    return (
                      <button
                        key={visit.id}
                        type="button"
                        title={`${visitTitle(visit)}, ${timeWords(timeOf(start))} – ${timeWords(timeOf(start + length))}`}
                        {...visitHandlers(visit, entry.day)}
                        className={cn(
                          "absolute z-20 flex flex-col overflow-hidden rounded-md border-l-4 border-primary bg-muted px-1.5 py-1 text-left text-xs hover:bg-hover",
                          canDrag(visit) && "cursor-grab touch-none active:cursor-grabbing",
                          visit.isTentative && "border border-l-4 border-dashed opacity-70",
                          visit.status === "DONE" && "opacity-50",
                          isMoving(visit) && "z-30 ring-2 ring-primary shadow-lg",
                        )}
                        style={{
                          top: (start - rangeStart) * PIXELS_PER_MINUTE + 1,
                          height: Math.max(length * PIXELS_PER_MINUTE - 2, 22),
                          left: `calc(${(lane / laneCount) * 100}% + 2px)`,
                          width: `calc(${100 / laneCount}% - 4px)`,
                        }}
                      >
                        <span className="font-semibold tabular-nums">
                          {visit.status === "DONE" && <Check className="mr-0.5 inline size-3" aria-hidden />}
                          {timeWords(timeOf(start))}
                        </span>
                        <span className="line-clamp-3 break-words">{visitTitle(visit)}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        {settings.canBook && <p className="border-t px-4 py-2 text-xs text-muted-foreground sm:px-6">Drag a visit to move it. Tap one to change it.</p>}
      </Section>
    </div>
  );
}

/** Phones: the seven days as a list. Tap a visit to change it. */
function WeekList({
  days,
  today,
  settings,
  onOpen,
  onTimeOff,
}: {
  days: AgendaDayJson[];
  today: string;
  settings: WeekSettingsJson;
  onOpen: (visit: AgendaVisitJson) => void;
  onTimeOff: (day: string, entry: LeaveJson | null) => void;
}) {
  return (
    <div className="md:hidden">
      <Section flush>
        <ul className={rowLines}>
          {days.map((entry) => {
            const load = dayLoad(entry, settings);
            return (
              <li key={entry.day} className={cn("flex gap-3 py-2 pr-2 pl-4", entry.day < today && "text-muted-foreground")}>
                <div className={cn("w-11 shrink-0 pt-1", entry.day === today && "text-primary")}>
                  <p className="text-xs font-semibold uppercase">{dateWords(entry.day, { weekday: "short" })}</p>
                  <p className="text-xl leading-tight font-bold">{Number(entry.day.slice(8))}</p>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
                  {(load.marker || entry.away) && (
                    <span className="flex flex-wrap gap-1">
                      <LoadChip {...load} />
                      {entry.away && <span className="rounded bg-warning/20 px-1.5 py-0.5 text-xs font-semibold text-foreground">{AWAY_WORDS[entry.away.part]}</span>}
                    </span>
                  )}
                  {entry.visits.map((visit) => (
                    <button
                      key={`${visit.id}-${entry.day}`}
                      type="button"
                      onClick={() => onOpen(visit)}
                      className={cn(
                        "flex min-h-touch min-w-0 items-center gap-2 rounded-md text-left text-sm text-foreground hover:bg-hover",
                        (visit.isTentative || visit.status === "DONE") && "opacity-60",
                      )}
                    >
                      <span className="w-16 shrink-0 font-semibold tabular-nums">
                        {visit.status === "DONE" ? "✓ " : ""}
                        {visit.isAllDay ? (visit.day === visit.lastDay ? "All day" : `Day ${daysApart(visit.day, entry.day) + 1}`) : timeWords(visit.startTime)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{visitTitle(visit)}</span>
                      {visit.isTentative && visit.status === "BOOKED" && <span className="shrink-0 rounded-full border border-dashed px-2 py-0.5 text-xs font-semibold">Tentative</span>}
                    </button>
                  ))}
                  {!entry.away && !entry.visits.length && <span className="flex min-h-touch items-center text-sm">Nothing booked</span>}
                </div>
                <DayMenu
                  entry={entry}
                  label={dateWords(entry.day, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                  onTimeOff={onTimeOff}
                />
              </li>
            );
          })}
        </ul>
      </Section>
    </div>
  );
}
