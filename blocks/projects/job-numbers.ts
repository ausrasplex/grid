// Job number rules (docs/stage-2-projects.md "Job numbers"), with no imports
// so they're unit-tested.

export const DEFAULT_JOB_NUMBERING = { prefix: "J-", startAt: 1001 };

export interface JobNumbering {
  /** Goes in front of the number: "J-", "SPK-", or nothing. */
  prefix: string;
  /** The first number used when nothing higher has been used yet. */
  startAt: number;
}

/**
 * The number part of a job number that has this prefix ("J-1042" → 1042),
 * or null when it doesn't fit the pattern (another prefix, letters after).
 * Case and spaces between the prefix and number don't matter.
 */
export function numberAfterPrefix(value: string, prefix: string): number | null {
  const cleanValue = value.trim().toLowerCase();
  const cleanPrefix = prefix.trim().toLowerCase();
  if (!cleanValue.startsWith(cleanPrefix)) return null;
  const rest = cleanValue.slice(cleanPrefix.length).trim();
  if (!/^\d+$/.test(rest)) return null;
  return Number(rest);
}

/**
 * The next job number: one more than the highest already used with this
 * prefix (numbers someone typed themselves count, so they're skipped over),
 * and never below the starting number.
 */
export function nextJobNumberFrom(usedNumbers: string[], numbering: JobNumbering): string {
  const highest = usedNumbers.reduce((highestSoFar, value) => {
    const numberPart = numberAfterPrefix(value, numbering.prefix);
    return numberPart !== null && numberPart > highestSoFar ? numberPart : highestSoFar;
  }, numbering.startAt - 1);
  return `${numbering.prefix.trim()}${highest + 1}`;
}
