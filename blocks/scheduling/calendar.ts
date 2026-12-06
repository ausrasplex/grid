// The month and fortnight on Home (docs/home-widgets.md "Fortnight" and
// "Calendar"): plain date sums with no database and no "use client", so the
// server, the screens and the tests all use them. Days are "2026-12-03",
// weeks start Monday.

const DAY = 86_400_000;

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
const dateWords = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { ...options, timeZone: "UTC" });

/** The most dots a calendar day shows; more visits than this add a "+". */
export const MOST_DOTS = 4;

/** The first of the month a day is in: "2026-12-01" from "2026-12-17". */
export function monthStartOf(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The first of the month before or after: moveMonth("2026-12-01", 1) is "2027-01-01". */
export function moveMonth(monthStart: string, months: number): string {
  const year = Number(monthStart.slice(0, 4));
  const month = Number(monthStart.slice(5, 7)) - 1 + months;
  const date = new Date(Date.UTC(year, month, 1));
  return date.toISOString().slice(0, 10);
}

/**
 * Every day the month's calendar shows: from the Monday on or before the 1st
 * to the Sunday on or after the last day, so whole weeks (four to six rows).
 */
export function monthGridDays(monthStart: string): string[] {
  const lastDay = addDays(moveMonth(monthStart, 1), -1);
  const firstShown = mondayOf(monthStart);
  const lastShown = addDays(mondayOf(lastDay), 6);
  const days: string[] = [];
  for (let day = firstShown; day <= lastShown; day = addDays(day, 1)) days.push(day);
  return days;
}

/** "December 2026" */
export function monthWords(monthStart: string): string {
  return dateWords(monthStart, { month: "long", year: "numeric" });
}

/** The fortnight on Home: this week's Monday and next week's. */
export function fortnightMondays(today: string): [string, string] {
  const thisMonday = mondayOf(today);
  return [thisMonday, addDays(thisMonday, 7)];
}

/** "Mon 7 – Sun 13 Dec", or "Mon 28 Dec – Sun 3 Jan" across two months. */
export function weekRangeWords(monday: string): string {
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  const first = `${dateWords(monday, { weekday: "short" })} ${Number(monday.slice(8))}${sameMonth ? "" : ` ${dateWords(monday, { month: "short" })}`}`;
  return `${first} – ${dateWords(sunday, { weekday: "short" })} ${Number(sunday.slice(8))} ${dateWords(sunday, { month: "short" })}`;
}

/**
 * Full or Over against your busy day warning (the same as the Schedule's
 * week view): Full at the limit, Over past it, nothing with no limit set.
 */
export function busyDayMarker(ownVisitCount: number, dailyVisitWarningLimit: number | null): "Full" | "Over" | null {
  if (!dailyVisitWarningLimit) return null;
  if (ownVisitCount > dailyVisitWarningLimit) return "Over";
  if (ownVisitCount === dailyVisitWarningLimit) return "Full";
  return null;
}

/** A day's dots: one per visit up to MOST_DOTS, hollow when tentative, and whether there are more. */
export function dayDots(visits: { isTentative: boolean }[]): { dots: { isTentative: boolean }[]; hasMore: boolean } {
  return {
    dots: visits.slice(0, MOST_DOTS).map((visit) => ({ isTentative: visit.isTentative })),
    hasMore: visits.length > MOST_DOTS,
  };
}
