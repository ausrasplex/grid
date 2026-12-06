// One week, Monday to Sunday, as This week and Fortnight on Home draw it
// (docs/home-widgets.md). Wide: seven columns from tablet up, the list on
// phones. Normal: the list. No hooks and no "use client", so the server's
// This week and the Fortnight's arrows both use it.
import { cn, rowLines } from "@grid/ui";
import type { WidgetSize } from "@grid/core";
import { dateNumber, shortDayName, type GlanceDay, type GlanceVisit } from "./glance";

const isFaded = (visit: GlanceVisit) => visit.isTentative || visit.isDone;

export function WeekGlance({ days, today, size }: { days: GlanceDay[]; today: string; size: WidgetSize }) {
  const columns = (
    <div className="hidden grid-cols-7 gap-1.5 px-3 pb-3 sm:grid">
      {days.map((entry) => (
        <div key={entry.day} className={cn("flex min-h-36 min-w-0 flex-col gap-1.5 rounded-lg bg-muted/40 p-2", entry.day === today && "ring-2 ring-primary")}>
          <div className="text-center">
            <p className="text-xs font-semibold text-muted-foreground uppercase">{shortDayName(entry.day)}</p>
            <p className="text-lg leading-tight font-bold">{dateNumber(entry.day)}</p>
          </div>
          {entry.awayWords && <span className="rounded bg-warning/20 px-1.5 py-0.5 text-center text-xs font-semibold">{entry.awayWords}</span>}
          {entry.visits.map((visit) => (
            <a key={visit.key} href={`/jobs/${visit.jobId}`} className={cn("block min-w-0 rounded px-1 py-0.5 text-xs hover:bg-muted", isFaded(visit) && "opacity-60")} title={visit.words}>
              <span className="font-semibold tabular-nums">
                {visit.isDone ? "✓ " : ""}
                {visit.time}
              </span>
              <span className="line-clamp-2 break-words">{visit.words}</span>
              {visit.who && <span className="text-muted-foreground">{visit.who}</span>}
            </a>
          ))}
        </div>
      ))}
    </div>
  );

  const list = (
    <ul className={cn(rowLines, size !== "normal" && "sm:hidden")}>
      {days.map((entry) => (
        <li key={entry.day} className={cn("flex gap-3 px-4 py-2.5 sm:px-6", entry.day < today && "opacity-60")}>
          <div className={cn("w-12 shrink-0", entry.day === today && "text-primary")}>
            <p className="text-xs font-semibold uppercase">{shortDayName(entry.day)}</p>
            <p className="text-lg leading-tight font-bold">{dateNumber(entry.day)}</p>
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
            {entry.awayWords && <span className="w-fit rounded bg-warning/20 px-1.5 py-0.5 text-xs font-semibold">{entry.awayWords}</span>}
            {entry.visits.map((visit) => (
              <a key={visit.key} href={`/jobs/${visit.jobId}`} className={cn("flex min-w-0 gap-2 text-sm hover:underline", isFaded(visit) && "opacity-60")}>
                <span className="w-16 shrink-0 font-semibold tabular-nums">
                  {visit.isDone ? "✓ " : ""}
                  {visit.time}
                </span>
                <span className="min-w-0 flex-1 truncate">{visit.words}</span>
                {visit.who && <span className="shrink-0 text-xs text-muted-foreground">{visit.who}</span>}
              </a>
            ))}
            {!entry.awayWords && !entry.visits.length && <span className="text-sm text-muted-foreground">Nothing booked</span>}
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {size !== "normal" && columns}
      {list}
    </>
  );
}
