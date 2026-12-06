"use client";

// Home's Calendar (docs/home-widgets.md "Calendar"): the month, with a dot
// for each visit on each day (up to four, then a +). Hollow dots are
// tentative; dots turn Full or Over against your busy day warning; days away
// are shaded. Tap a day to see its visits under the calendar. The arrows
// step through months (loaded from the Schedule's agenda), Today comes back.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { WidgetCard, api, cn, rowLines } from "@grid/ui";
import type { WidgetSize } from "@grid/core";
import { busyDayMarker, dayDots, monthGridDays, monthStartOf, monthWords, moveMonth } from "../calendar";
import { glanceDays, type GlanceDay, type GlanceViewer } from "./glance";
import type { AgendaDayJson } from "./types";

const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

const longDayWords = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const shortDayWords = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function CalendarWidget({
  look,
  title,
  size,
  today,
  initialDays,
  viewer,
  dailyVisitWarningLimit,
}: {
  look: "grid" | "soft";
  title: string;
  size: WidgetSize;
  today: string;
  /** This month's calendar days (whole weeks), from the agenda. */
  initialDays: AgendaDayJson[];
  viewer: GlanceViewer;
  dailyVisitWarningLimit: number | null;
}) {
  const thisMonth = monthStartOf(today);
  const [monthStart, setMonthStart] = useState(thisMonth);
  const [selectedDay, setSelectedDay] = useState(today);
  // Each month's days once loaded, by the month's first day.
  const [monthsLoaded, setMonthsLoaded] = useState<Record<string, GlanceDay[]>>(() => ({ [thisMonth]: glanceDays(initialDays, viewer) }));
  const [loadingMonth, setLoadingMonth] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const gridDays = monthGridDays(monthStart);
  const daysByDate = new Map((monthsLoaded[monthStart] ?? []).map((entry) => [entry.day, entry]));
  const monthVisitCount = gridDays.filter((day) => day.startsWith(monthStart.slice(0, 7))).reduce((sum, day) => sum + (daysByDate.get(day)?.visits.length ?? 0), 0);

  async function showMonth(nextMonth: string, dayToSelect?: string) {
    setMonthStart(nextMonth);
    setLoadError(null);
    if (dayToSelect) setSelectedDay(dayToSelect);
    if (monthsLoaded[nextMonth]) return;
    const shownDays = monthGridDays(nextMonth);
    setLoadingMonth(nextMonth);
    try {
      const agendaDays = await api<AgendaDayJson[]>(`/scheduling/agenda?from=${shownDays[0]}&to=${shownDays.at(-1)}`);
      setMonthsLoaded((loaded) => ({ ...loaded, [nextMonth]: glanceDays(agendaDays, viewer) }));
    } catch {
      setLoadError("Couldn't load this month. Try again.");
    } finally {
      setLoadingMonth((current) => (current === nextMonth ? null : current));
    }
  }

  const selected = daysByDate.get(selectedDay) ?? (monthsLoaded[monthStartOf(selectedDay)] ?? []).find((entry) => entry.day === selectedDay) ?? null;
  const selectedMarker = selected ? busyDayMarker(selected.ownVisitCount, dailyVisitWarningLimit) : null;
  const tentativeCount = selected?.visits.filter((visit) => visit.isTentative).length ?? 0;
  const selectedVisitCount = selected?.visits.length ?? 0;
  const selectedSubtitle = [
    selectedDay === today ? "Today" : null,
    selectedVisitCount ? `${selectedVisitCount} visit${selectedVisitCount === 1 ? "" : "s"}` : "No visits",
    tentativeCount ? `${tentativeCount} tentative` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const isLoading = loadingMonth === monthStart;
  const isAwayFromToday = monthStart !== thisMonth || selectedDay !== today;

  const calendar = (
    <div className="px-2 pb-2 sm:px-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center">
          <MonthArrow direction="back" onClick={() => showMonth(moveMonth(monthStart, -1))} />
          <p className="min-w-32 text-center font-semibold" aria-live="polite">
            {monthWords(monthStart)}
          </p>
          <MonthArrow direction="forward" onClick={() => showMonth(moveMonth(monthStart, 1))} />
        </div>
        {isAwayFromToday && (
          <button type="button" onClick={() => showMonth(thisMonth, today)} className="min-h-touch rounded-full border border-border px-4 text-sm font-semibold hover:bg-hover">
            Today
          </button>
        )}
      </div>

      <div className="grid grid-cols-7 gap-0.5 pt-1" aria-hidden="true">
        {WEEKDAY_LETTERS.map((letter, index) => (
          <span key={index} className="py-0.5 text-center text-xs font-semibold text-muted-foreground">
            {letter}
          </span>
        ))}
      </div>
      <div className={cn("grid grid-cols-7 gap-0.5 transition-opacity", isLoading && "opacity-50")}>
        {gridDays.map((day) => {
          const isInMonth = day.startsWith(monthStart.slice(0, 7));
          const entry = isInMonth ? daysByDate.get(day) : undefined;
          const visits = entry?.visits ?? [];
          const { dots, hasMore } = dayDots(visits);
          const marker = entry ? busyDayMarker(entry.ownVisitCount, dailyVisitWarningLimit) : null;
          const isSelected = day === selectedDay;
          const isToday = day === today;
          const isPast = day < today;
          const label = [shortDayWords(day), visits.length ? `${visits.length} visit${visits.length === 1 ? "" : "s"}` : "nothing booked", marker, entry?.awayWords].filter(Boolean).join(", ");
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              aria-label={label}
              aria-pressed={isSelected}
              className={cn(
                "relative flex min-h-13 flex-col items-center gap-1 rounded-xl pt-1 pb-1.5 hover:bg-hover",
                !isInMonth && "opacity-35",
                entry?.awayPart === "WHOLE" && "bg-warning/20 shadow-[inset_0_-3px_0_var(--color-warning)]",
                isSelected && "bg-muted ring-2 ring-ring",
              )}
            >
              <span
                className={cn(
                  "flex size-6.5 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums",
                  isToday ? "bg-primary font-bold text-primary-foreground" : isPast && "text-muted-foreground",
                )}
              >
                {Number(day.slice(8))}
              </span>
              <span className="flex h-1.5 items-center justify-center gap-[3px]">
                {dots.map((dot, index) => (
                  <span
                    key={index}
                    className={cn(
                      "size-1.5 rounded-full",
                      isPast && "opacity-50",
                      dot.isTentative ? "border-[1.5px]" : "",
                      dot.isTentative
                        ? marker === "Over" ? "border-destructive" : marker === "Full" ? "border-warning" : "border-primary"
                        : marker === "Over" ? "bg-destructive" : marker === "Full" ? "bg-warning" : "bg-primary",
                    )}
                  />
                ))}
                {hasMore && <span className="text-[10px] leading-none font-bold text-muted-foreground">+</span>}
              </span>
              {entry?.awayPart === "PART" && <span className="h-[3px] w-4.5 rounded-full bg-warning" />}
            </button>
          );
        })}
      </div>
      {loadError && <p className="px-2 pt-2 text-sm text-destructive">{loadError}</p>}

      <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 px-2 pt-3 text-xs text-muted-foreground" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-primary" />
          Visit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full border-[1.5px] border-primary" />
          Tentative
        </span>
        {dailyVisitWarningLimit && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-warning" />
              Full
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-destructive" />
              Over
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-3.5 rounded-[3px] bg-warning/20 shadow-[inset_0_-3px_0_var(--color-warning)]" />
          Away
        </span>
      </div>
    </div>
  );

  const dayList = (
    <div className={cn("border-t border-border", size !== "normal" && "sm:border-t-0 sm:border-l")}>
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2 sm:px-6">
        <div className="min-w-0">
          <p className="font-semibold">{longDayWords(selectedDay)}</p>
          <p className="text-sm text-muted-foreground">{selectedSubtitle}</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          {selectedMarker && dailyVisitWarningLimit && (
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", selectedMarker === "Over" ? "bg-destructive/20 text-destructive" : "bg-warning/20")}>
              {selectedMarker} · {selected?.ownVisitCount} of {dailyVisitWarningLimit}
            </span>
          )}
          {selected?.awayWords && <span className="rounded bg-warning/20 px-1.5 py-0.5 text-xs font-semibold">{selected.awayWords}</span>}
        </div>
      </div>
      {selected?.visits.length ? (
        <ul className={cn(rowLines, "pb-2")}>
          {selected.visits.map((visit) => (
            <li key={visit.key}>
              <a href={`/jobs/${visit.jobId}`} className={cn("flex min-h-touch-lg items-center gap-3 px-4 py-2 hover:bg-hover sm:px-6", (visit.isTentative || visit.isDone) && "opacity-70")}>
                <span className="w-16 shrink-0 text-sm font-semibold tabular-nums">
                  {visit.isDone ? "✓ " : ""}
                  {visit.time}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{visit.words}</span>
                  <span className="truncate text-sm text-muted-foreground">{[visit.suburb, visit.isTentative ? "Tentative" : null].filter(Boolean).join(" · ") || "Visit"}</span>
                </span>
                {visit.who && <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{visit.who}</span>}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-4 text-muted-foreground sm:px-6">{isLoading ? "Loading…" : "Nothing booked."}</p>
      )}
    </div>
  );

  return (
    <WidgetCard look={look} title={title} subtitle={`${monthWords(monthStart)} · ${monthVisitCount ? `${monthVisitCount} visit${monthVisitCount === 1 ? "" : "s"}` : "nothing booked"}`} href="/schedule" linkLabel="Schedule">
      <div className={cn(size !== "normal" && "sm:grid sm:grid-cols-2")}>
        {calendar}
        {dayList}
      </div>
    </WidgetCard>
  );
}

function MonthArrow({ direction, onClick }: { direction: "back" | "forward"; onClick: () => void }) {
  const Arrow = direction === "back" ? ChevronLeft : ChevronRight;
  return (
    <button type="button" onClick={onClick} aria-label={direction === "back" ? "Previous month" : "Next month"} className="flex size-touch items-center justify-center rounded-full hover:bg-hover">
      <Arrow className="size-5" aria-hidden="true" />
    </button>
  );
}
