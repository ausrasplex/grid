// The Schedule's days made ready for Home's This week, Fortnight and Calendar
// widgets: only the visits this person sees, each with its time, words and
// who it's for. No "use client": the server widgets and the screens both use it.
import { timeWords } from "../words";
import type { AgendaDayJson } from "./types";

/** Who's looking at Home. */
export interface GlanceViewer {
  userId: string;
  /** "See everyone's visits on Home" (scheduling.everyone.view); otherwise only their own and nobody's. */
  seesEveryone: boolean;
  /** First names by user id, to say who each visit is for. Null while solo, or for people who see only their own. */
  firstNames: Record<string, string> | null;
}

export interface GlanceVisit {
  /** Unique within the day (a visit over several days shows on each). */
  key: string;
  jobId: string;
  /** "Rough-in – Smith reno" */
  words: string;
  /** "8:00 am", or "All day". */
  time: string;
  suburb: string | null;
  isTentative: boolean;
  isDone: boolean;
  /** "You", "Sam", or null when there's nobody to say. */
  who: string | null;
}

export interface GlanceDay {
  day: string;
  /** "Away", "Away morning"…, or null. */
  awayWords: string | null;
  /** Away the whole day, or only part of it. */
  awayPart: "WHOLE" | "PART" | null;
  visits: GlanceVisit[];
  /** Visits that are yours (or nobody's): what counts towards your busy day warning. */
  ownVisitCount: number;
}

export const AWAY_WORDS = { WHOLE: "Away", MORNING: "Away morning", AFTERNOON: "Away afternoon", HOURS: "Away some hours" } as const;

export function glanceDays(days: AgendaDayJson[], viewer: GlanceViewer): GlanceDay[] {
  const isMine = (assignedUserId: string | null) => !assignedUserId || assignedUserId === viewer.userId;
  const whoFor = (assignedUserId: string | null) =>
    !viewer.firstNames || !assignedUserId ? null : assignedUserId === viewer.userId ? "You" : (viewer.firstNames[assignedUserId] ?? "Someone else");
  return days.map((entry) => {
    const shown = entry.visits.filter((visit) => viewer.seesEveryone || isMine(visit.assignedUserId));
    return {
      day: entry.day,
      awayWords: entry.away ? AWAY_WORDS[entry.away.part] : null,
      awayPart: entry.away ? (entry.away.part === "WHOLE" ? "WHOLE" : "PART") : null,
      ownVisitCount: entry.visits.filter((visit) => isMine(visit.assignedUserId)).length,
      visits: shown.map((visit) => ({
        key: `${visit.id}-${entry.day}`,
        jobId: visit.job.id,
        words: [visit.label, visit.job.name].filter(Boolean).join(" – "),
        time: visit.isAllDay ? "All day" : timeWords(visit.startTime),
        suburb: visit.job.suburb,
        isTentative: visit.isTentative,
        isDone: visit.status === "DONE",
        who: whoFor(visit.assignedUserId),
      })),
    };
  });
}

/** "WED" style short day name, and the date's number. */
export const shortDayName = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { weekday: "short", timeZone: "UTC" });
export const dateNumber = (day: string) => Number(day.slice(8));

/** "8 visits", "1 visit", "nothing booked". */
export function visitCountWords(days: GlanceDay[]): string {
  const count = days.reduce((sum, entry) => sum + entry.visits.length, 0);
  return count ? `${count} visit${count === 1 ? "" : "s"}` : "nothing booked";
}
