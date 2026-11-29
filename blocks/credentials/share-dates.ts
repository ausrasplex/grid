// When a Wallet link stops working. No server code here, so the tests use it.

const DAY = 86_400_000;

/** How far the time zone is ahead of UTC at that moment, in milliseconds. */
function zoneOffset(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-AU", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The last second of a day ("YYYY-MM-DD") in the time zone, e.g. 11:59:59 pm in Melbourne. */
export function endOfDay(day: string, timeZone = process.env.TZ || "Australia/Melbourne"): Date {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const wallClock = Date.UTC(year, month - 1, date, 23, 59, 59);
  // Work the offset out twice so a daylight saving change that day still lands right.
  const firstGuess = wallClock - zoneOffset(wallClock, timeZone);
  return new Date(wallClock - zoneOffset(firstGuess, timeZone));
}

/** When a new link stops: a number of days from now, or the end of the chosen day. */
export function shareEndsAt(choice: { days?: number | null; endsOn?: string | null }, now = Date.now(), timeZone?: string): Date {
  if (choice.days) return new Date(now + choice.days * DAY);
  return endOfDay(choice.endsOn!, timeZone);
}
