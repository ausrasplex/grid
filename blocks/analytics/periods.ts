// Date ranges and ranked lists for Analytics (docs/analytics-block.md).
// Plain days ("2026-12-04") in the server's timezone; weeks start Monday;
// the financial year runs 1 July to 30 June. No database here, so it's
// tested on its own.

export type DateRangeKey = "thisWeek" | "thisMonth" | "thisQuarter" | "thisFinancialYear";

export const DATE_RANGE_KEYS: readonly DateRangeKey[] = ["thisWeek", "thisMonth", "thisQuarter", "thisFinancialYear"];

export interface Period {
  firstDay: string;
  lastDay: string;
  /** "This month", "Last month". */
  label: string;
}

export interface PeriodWithPrevious extends Period {
  range: DateRangeKey;
  previous: Period;
}

const pad = (value: number) => String(value).padStart(2, "0");
const dayOf = (year: number, month: number, date: number) => `${year}-${pad(month)}-${pad(date)}`;
/** Last day of a month (month 1–12). */
const lastDateOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** A run of whole months: first month (1–12) of the year, and how many. */
function months(year: number, firstMonth: number, count: number): { firstDay: string; lastDay: string } {
  const endMonthIndex = firstMonth - 1 + count - 1;
  const endYear = year + Math.floor(endMonthIndex / 12);
  const endMonth = (endMonthIndex % 12) + 1;
  return { firstDay: dayOf(year, firstMonth, 1), lastDay: dayOf(endYear, endMonth, lastDateOf(endYear, endMonth)) };
}

/** The range a widget or full view asked for, around today, with the period before it to compare. */
export function periodFor(range: DateRangeKey, today: string): PeriodWithPrevious {
  const [year, month] = today.split("-").map(Number) as [number, number];
  switch (range) {
    case "thisWeek": {
      const firstDay = mondayOf(today);
      return { range, firstDay, lastDay: addDays(firstDay, 6), label: "This week", previous: { firstDay: addDays(firstDay, -7), lastDay: addDays(firstDay, -1), label: "Last week" } };
    }
    case "thisMonth": {
      const current = months(year, month, 1);
      const previousYear = month === 1 ? year - 1 : year;
      const previousMonth = month === 1 ? 12 : month - 1;
      return { range, ...current, label: "This month", previous: { ...months(previousYear, previousMonth, 1), label: "Last month" } };
    }
    case "thisQuarter": {
      const firstMonth = Math.floor((month - 1) / 3) * 3 + 1;
      const current = months(year, firstMonth, 3);
      const previousYear = firstMonth === 1 ? year - 1 : year;
      const previousFirstMonth = firstMonth === 1 ? 10 : firstMonth - 3;
      return { range, ...current, label: "This quarter", previous: { ...months(previousYear, previousFirstMonth, 3), label: "Last quarter" } };
    }
    case "thisFinancialYear": {
      // 1 July to 30 June: July 2026 – June 2027 is FY 2026–27.
      const startYear = month >= 7 ? year : year - 1;
      const current = months(startYear, 7, 12);
      return {
        range,
        ...current,
        label: `FY ${startYear}–${String(startYear + 1).slice(2)}`,
        previous: { ...months(startYear - 1, 7, 12), label: `FY ${startYear - 1}–${String(startYear).slice(2)}` },
      };
    }
  }
}

/** A range key from a page address, or This month. */
export function rangeFromParam(value: string | undefined): DateRangeKey {
  return DATE_RANGE_KEYS.includes(value as DateRangeKey) ? (value as DateRangeKey) : "thisMonth";
}

/** Mondays of the weeks that touch a period. */
export function weeksIn(firstDay: string, lastDay: string): string[] {
  const weeks: string[] = [];
  for (let monday = mondayOf(firstDay); monday <= lastDay; monday = addDays(monday, 7)) weeks.push(monday);
  return weeks;
}

export interface RankedEntry {
  key: string;
  label: string;
  count: number;
}

/**
 * Biggest first; ties sorted alphabetically so the order never jumps around.
 * `limit` cuts the list (the tile's Top: N); leave it out for the full view.
 */
export function rank(entries: readonly RankedEntry[], limit?: number): RankedEntry[] {
  const sorted = [...entries].sort((first, second) => second.count - first.count || first.label.localeCompare(second.label, "en-AU"));
  return limit === undefined ? sorted : sorted.slice(0, limit);
}

/** Change against the period before, as a whole percent; null when there's nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** Days of the week by visits, busiest first (ties in week order). */
export function busiestDays(perWeekday: number[], limit?: number): RankedEntry[] {
  const entries = perWeekday.map((count, index) => ({ key: String(index), label: WEEKDAY_NAMES[index]!, count, order: index }));
  const sorted = entries.sort((first, second) => second.count - first.count || first.order - second.order).map(({ order: _order, ...entry }) => entry);
  return limit === undefined ? sorted : sorted.slice(0, limit);
}
