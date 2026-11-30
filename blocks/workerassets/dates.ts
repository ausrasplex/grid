// Dates for a worker's own gear: when a Service routine is next due, how a
// warranty reads, and whether something lent out is late back. Plain
// functions, tested. The same rules as Company Assets (docs/assets-block.md
// §4) and Docket's service plans: a routine every so many months counts
// from the latest check that covered it, and for one that must be passed
// (test & tag) only a pass counts.
//   ok       due later than a month away
//   soon     due within 30 days, or never done yet
//   overdue  past its due date
//   none     no interval set

export type DueTone = "ok" | "soon" | "overdue" | "none";

export interface Due {
  tone: DueTone;
  /** "Due 3 Mar 2027", "Due in 12 days", "Overdue · 4 days late", "Not done yet". */
  text: string;
  /** "2027-03-03", or null when there's no date. */
  dueOn: string | null;
}

export interface RoutineLike {
  id: string;
  everyMonths: number | null;
  mustPass: boolean;
}

export interface CheckLike {
  /** "2026-11-26". */
  date: string;
  routineIds: string[];
  result: "PASS" | "FAIL";
}

/** How close "soon" is. */
export const SOON_DAYS = 30;

const DAY_MS = 86_400_000;
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Whole days from one day to another ("2026-11-30" to "2026-12-02" is 2). */
export const daysBetween = (fromDay: string, toDay: string) => Math.round((toTime(toDay) - toTime(fromDay)) / DAY_MS);

/** "3 Mar 2027". */
export function dayText(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** The day so many months on, kept to the end of a shorter month (31 Jan + 1 month = 28 Feb). */
export function addMonths(day: string, months: number) {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDayOfMonth = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date, lastDayOfMonth));
  return target.toISOString().slice(0, 10);
}

/** Today's date ("2026-11-26") where the server is (TZ, as the Wallet does). */
export function today(now = new Date(), timeZone = process.env.TZ || "Australia/Melbourne") {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The latest check covering a routine that counts (a pass, for a must-pass routine). */
export function lastDone(routine: RoutineLike, checks: CheckLike[]): string | null {
  let latest: string | null = null;
  for (const check of checks) {
    if (!check.routineIds.includes(routine.id)) continue;
    if (routine.mustPass && check.result !== "PASS") continue;
    if (!latest || check.date > latest) latest = check.date;
  }
  return latest;
}

/** When a routine is next due, and how it reads. */
export function routineDue(routine: RoutineLike, checks: CheckLike[], todayIs = today()): Due {
  if (!routine.everyMonths) return { tone: "none", text: "No interval set", dueOn: null };
  const last = lastDone(routine, checks);
  if (!last) return { tone: "soon", text: routine.mustPass ? "Not done yet" : "Not logged yet", dueOn: null };
  const dueOn = addMonths(last, routine.everyMonths);
  const days = daysBetween(todayIs, dueOn);
  if (days < 0) return { tone: "overdue", text: `Overdue · ${-days} day${days === -1 ? "" : "s"} late`, dueOn };
  if (days === 0) return { tone: "soon", text: "Due today", dueOn };
  if (days <= SOON_DAYS) return { tone: "soon", text: `Due in ${days} day${days === 1 ? "" : "s"}`, dueOn };
  return { tone: "ok", text: `Due ${dayText(dueOn)}`, dueOn };
}

/** The soonest due date among the must-pass routines that have been passed at least once. */
export function nextServiceDue(routines: RoutineLike[], checks: CheckLike[]): string | null {
  let soonest: string | null = null;
  for (const routine of routines) {
    if (!routine.mustPass || !routine.everyMonths) continue;
    const last = lastDone(routine, checks);
    if (!last) continue;
    const dueOn = addMonths(last, routine.everyMonths);
    if (!soonest || dueOn < soonest) soonest = dueOn;
  }
  return soonest;
}

/** The list card's chip from the kept due date: overdue, or due within 30 days. Null when it's fine. */
export function serviceChip(dueOn: string | null, todayIs = today()): Due | null {
  if (!dueOn) return null;
  const days = daysBetween(todayIs, dueOn);
  if (days < 0) return { tone: "overdue", text: "Test overdue", dueOn };
  if (days <= SOON_DAYS) return { tone: "soon", text: days === 0 ? "Test due today" : `Test due in ${days} day${days === 1 ? "" : "s"}`, dueOn };
  return null;
}

/**
 * The test & tag colour for a date (AS/NZS 3760 colour rotation, the one
 * most Australian sites use): Red Dec–Feb, Green Mar–May, Blue Jun–Aug,
 * Yellow Sep–Nov.
 */
export function tagColourFor(day: string): "RED" | "GREEN" | "BLUE" | "YELLOW" {
  const month = Number(day.slice(5, 7));
  if (month === 12 || month <= 2) return "RED";
  if (month <= 5) return "GREEN";
  if (month <= 8) return "BLUE";
  return "YELLOW";
}

export const TAG_COLOURS = ["RED", "GREEN", "BLUE", "YELLOW"] as const;

/** A routine that's test & tag, which shows the tag colour in the log. */
export const isTestAndTag = (name: string) => /test\s*(&|and|n)\s*tag/i.test(name);

export interface WarrantyState {
  tone: "ok" | "soon" | "expired" | "none";
  /** "Warranty to 3 Mar 2031", "Warranty ends in 21 days", "Warranty ended 4 Jan 2025". */
  text: string;
}

/** How a warranty reads (Docket's): ending within 90 days is "soon". */
export function warrantyState(endsOn: string | null, todayIs = today()): WarrantyState {
  if (!endsOn) return { tone: "none", text: "No warranty recorded" };
  const days = daysBetween(todayIs, endsOn);
  if (days < 0) return { tone: "expired", text: `Warranty ended ${dayText(endsOn)}` };
  if (days <= 90) return { tone: "soon", text: days === 0 ? "Warranty ends today" : `Warranty ends in ${days} day${days === 1 ? "" : "s"}` };
  return { tone: "ok", text: `Warranty to ${dayText(endsOn)}` };
}

/** How a loan reads: "Lent to Dave", "Lent to Dave · back Fri 4 Dec", "Lent to Dave · 3 days late back". */
export function loanText(person: string, dueBack: string | null, todayIs = today()): { text: string; late: boolean } {
  if (!dueBack) return { text: `Lent to ${person}`, late: false };
  const days = daysBetween(todayIs, dueBack);
  if (days < 0) return { text: `Lent to ${person} · ${-days} day${days === -1 ? "" : "s"} late back`, late: true };
  if (days === 0) return { text: `Lent to ${person} · due back today`, late: false };
  return { text: `Lent to ${person} · back ${dayText(dueBack)}`, late: false };
}
