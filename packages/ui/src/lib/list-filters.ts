// The plain parts of list filters (Jobs, Sites; Dec 2026), kept apart from
// React so they can be tested: filters as web-address params, which rows a
// set of filters keeps, and date ranges like "This financial year".

/** A filter group as the server sends it (ListFilterGroup in @grid/core). */
export interface FilterGroupData {
  key: string;
  title: string;
  order: number;
  options: { value: string; label: string }[];
  matches: Record<string, string[]>;
}

/** Filters as the web address has them: each key with its values (money=unpaid&money=overdue). */
export type FilterParams = Record<string, string[]>;

/** Params → "tab=finished&money=unpaid&money=overdue", keys A to Z so the same filters always read the same. */
export function paramsToQuery(params: FilterParams): string {
  const search = new URLSearchParams();
  for (const key of Object.keys(params).sort()) for (const value of params[key] ?? []) if (value !== "") search.append(key, value);
  return search.toString();
}

/** "tab=finished&money=unpaid" → params, keeping only the keys asked for (every key but the search words when none are given). */
export function queryToParams(query: string, keys?: readonly string[]): FilterParams {
  const search = new URLSearchParams(query.replace(/^\?/, ""));
  const params: FilterParams = {};
  for (const key of keys ?? [...new Set(search.keys())].filter((key) => key !== "q")) {
    const values = search.getAll(key).filter((value) => value !== "");
    if (values.length) params[key] = [...new Set(values)];
  }
  return params;
}

/**
 * Does this row have what's picked in every group? Within a group any picked
 * choice will do; across groups, all must. `skip` leaves one group out (for
 * counting that group's own choices).
 */
export function rowMatchesGroups(rowId: string, groups: FilterGroupData[], params: FilterParams, skip?: string): boolean {
  for (const group of groups) {
    if (group.key === skip) continue;
    const picked = params[group.key];
    if (!picked?.length) continue;
    const has = group.matches[rowId] ?? [];
    if (!picked.some((value) => has.includes(value))) return false;
  }
  return true;
}

/** A local day as "2026-12-15". */
export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export type DateRangeChoice = "week" | "month" | "fy" | "custom";

/**
 * The days a "Started" choice covers, both included, as "YYYY-MM-DD":
 * this week (Monday to Sunday), this month, this financial year (1 July to
 * 30 June), or the custom from/to (either may be empty for open-ended).
 */
export function dateRange(choice: DateRangeChoice, today: Date, custom: { from?: string; to?: string } = {}): { from: string | null; to: string | null } {
  const year = today.getFullYear();
  const month = today.getMonth();
  if (choice === "week") {
    const monday = new Date(year, month, today.getDate() - ((today.getDay() + 6) % 7));
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return { from: isoDate(monday), to: isoDate(sunday) };
  }
  if (choice === "month") return { from: isoDate(new Date(year, month, 1)), to: isoDate(new Date(year, month + 1, 0)) };
  if (choice === "fy") {
    const startYear = month >= 6 ? year : year - 1;
    return { from: `${startYear}-07-01`, to: `${startYear + 1}-06-30` };
  }
  return { from: custom.from || null, to: custom.to || null };
}

/** Is this moment inside the range (by local day)? */
export function inDateRange(when: Date | string, range: { from: string | null; to: string | null }): boolean {
  const day = isoDate(new Date(when));
  return (!range.from || day >= range.from) && (!range.to || day <= range.to);
}
