"use client";

// Home's Fortnight (docs/home-widgets.md "Fortnight"): this week and next,
// one week at a time, drawn like This week. The arrows step between the two
// weeks; it always opens on this week.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { WidgetCard, cn } from "@grid/ui";
import type { WidgetSize } from "@grid/core";
import { weekRangeWords } from "../calendar";
import { visitCountWords, type GlanceDay } from "./glance";
import { WeekGlance } from "./WeekGlance";

const WEEK_NAMES = ["This week", "Next week"] as const;

export function FortnightWidget({
  look,
  title,
  size,
  today,
  days,
}: {
  look: "grid" | "soft";
  title: string;
  size: WidgetSize;
  today: string;
  /** Fourteen days: this week's Monday to next week's Sunday. */
  days: GlanceDay[];
}) {
  const [weekIndex, setWeekIndex] = useState<0 | 1>(0);
  const weeks = [days.slice(0, 7), days.slice(7, 14)];
  const shownWeek = weeks[weekIndex]!;
  const firstDay = days[0]?.day ?? today;
  const lastDay = days.at(-1)?.day ?? today;
  const fortnightWords = `${Number(firstDay.slice(8))}${firstDay.slice(5, 7) === lastDay.slice(5, 7) ? "" : ` ${monthShort(firstDay)}`} – ${Number(lastDay.slice(8))} ${monthShort(lastDay)}`;

  return (
    <WidgetCard look={look} title={title} subtitle={`${fortnightWords} · ${visitCountWords(days)}`} href="/schedule" linkLabel="Schedule">
      <div className="flex items-center justify-between gap-2 px-2 pb-2 sm:px-4">
        <WeekArrow direction="back" disabled={weekIndex === 0} onClick={() => setWeekIndex(0)} />
        <div className="flex min-w-0 flex-1 flex-col items-center text-center" aria-live="polite">
          <p className="font-semibold">{WEEK_NAMES[weekIndex]}</p>
          <p className="truncate text-xs text-muted-foreground">
            {weekRangeWords(shownWeek[0]?.day ?? firstDay)} · {visitCountWords(shownWeek)}
          </p>
          <span className="mt-1.5 flex gap-1" aria-hidden="true">
            {WEEK_NAMES.map((name, index) => (
              <span key={name} className={cn("h-1.5 rounded-full transition-all", index === weekIndex ? "w-3.5 bg-foreground" : "w-1.5 bg-border")} />
            ))}
          </span>
        </div>
        <WeekArrow direction="forward" disabled={weekIndex === 1} onClick={() => setWeekIndex(1)} />
      </div>
      <WeekGlance days={shownWeek} today={today} size={size} />
    </WidgetCard>
  );
}

function WeekArrow({ direction, disabled, onClick }: { direction: "back" | "forward"; disabled: boolean; onClick: () => void }) {
  const Arrow = direction === "back" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={direction === "back" ? "This week" : "Next week"}
      className="flex size-touch shrink-0 items-center justify-center rounded-full bg-muted hover:bg-hover disabled:bg-transparent disabled:opacity-30"
    >
      <Arrow className="size-5" aria-hidden="true" />
    </button>
  );
}

const monthShort = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { month: "short", timeZone: "UTC" });
