// Filters for the Jobs and Sites lists (Dec 2026; docs/stage-2-projects.md
// "The Jobs table" and docs/navigation.md §4). A list's own Block gives some
// groups (Client, Suburb…) and other Blocks add theirs through the
// `jobFilters` and `siteFilters` hooks (Money from Invoices, Quote from
// Quotes…), so the list never imports them. The page then shows each group in
// its Filters dialog as chips: any chip in a group, and every group.

/** One choice in a filter group: "Overdue", "Brunswick". */
export interface ListFilterOption {
  /** Stable, for the web address and saved filters: "overdue", a client id. */
  value: string;
  label: string;
}

/** A group of choices in a list's Filters dialog, and which rows match each. */
export interface ListFilterGroup {
  /**
   * Stable, for the web address and saved filters: "money", "suburb". Groups
   * from more than one Block with the same key become one group ("looseEnds":
   * Reports and Checklists).
   */
  key: string;
  /** "Money". */
  title: string;
  /** Where it sits in the dialog, lowest first (Jobs' own groups are 10–30; others 40 up). */
  order: number;
  options: ListFilterOption[];
  /** Row id (a job or site id) → the option values it has. A row left out has none. */
  matches: Record<string, string[]>;
}

/** Groups with the same key joined into one; empty ones dropped; in order. */
export function mergeFilterGroups(groups: ListFilterGroup[]): ListFilterGroup[] {
  const byKey = new Map<string, ListFilterGroup>();
  for (const group of groups) {
    const existing = byKey.get(group.key);
    if (!existing) {
      byKey.set(group.key, { ...group, options: [...group.options], matches: { ...group.matches } });
      continue;
    }
    for (const option of group.options) if (!existing.options.some((known) => known.value === option.value)) existing.options.push(option);
    for (const [rowId, values] of Object.entries(group.matches)) existing.matches[rowId] = [...new Set([...(existing.matches[rowId] ?? []), ...values])];
    existing.order = Math.min(existing.order, group.order);
  }
  return [...byKey.values()].filter((group) => group.options.length > 0).sort((first, second) => first.order - second.order || first.title.localeCompare(second.title));
}

/** Options from a list of names, A to Z, each its own value ("Brunswick"). */
export function optionsFromNames(names: Iterable<string>): ListFilterOption[] {
  return [...new Set([...names].map((name) => name.trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second, "en-AU")).map((name) => ({ value: name, label: name }));
}
