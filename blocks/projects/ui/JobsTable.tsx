"use client";

// /jobs: every job of the business in one searchable, sortable table, with
// what each holds (photos, plan sheets, documents) and, for people who
// finish jobs, how much space it takes. A table from tablet up; cards on a
// phone. docs/stage-2-projects.md "Job storage" and "The Jobs table".
//
// Filters (Dec 2026) sit in the Filters dialog, opened from the icon button
// beside the search box: Saved filters, Show, Active jobs that are, Started,
// then every group the server sends (Client, Suburb, Assigned to, Money,
// Quote, Loose ends, Lead source: Jobs' own and other Blocks' through the
// core `jobFilters` hook), and Sort by, each a drop-down, with Save beside
// the dialog's close button. They live in the web address, the
// last ones are remembered on this device, and sets can be saved by name.
// The Sites list works the same way.

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import type { JobSecondStatus } from "@grid/core";
import { SecondStatus, StageChip } from "./SecondStatus";
import {
  ActionButton,
  Badge,
  EmptyState,
  FilterButton,
  FilterChips,
  MultiSelectFilter,
  FiltersDialog,
  Input,
  List,
  PageHeader,
  RowChip,
  RowChips,
  SavedFilterChips,
  Scroller,
  SearchInput,
  Section,
  SelectFilter,
  Stack,
  buttonVariants,
  cn,
  dateRange,
  formatBytes,
  inDateRange,
  rowMatchesGroups,
  useListFilters,
  useSavedFilters,
  withCount,
  type ActiveFilter,
  type DateRangeChoice,
  type FilterGroupData,
} from "@grid/ui";

export interface JobsTableRowJson {
  id: string;
  name: string;
  jobNumber: string | null;
  clientName: string | null;
  siteName: string;
  address: string;
  status: "ACTIVE" | "COMPLETED" | "QUOTING" | "NOT_WON";
  /** An active job not started yet: "NEW" or "QUOTED". */
  stage: "NEW" | "QUOTED" | null;
  /** Finished and archived (phase 2e). */
  archived: boolean;
  startedAt: string;
  counts: Record<string, number>;
  storage: { originalBytes: number; copyBytes: number; archiveBytes: number; deletedBytes: number; unmeasured: number } | null;
  /** Active jobs: "Scheduled", "To be booked" (from Scheduling), or null. */
  secondStatus: JobSecondStatus | null;
}

type Tab = "active" | "finished" | "archived" | "all";
const TABS: readonly Tab[] = ["active", "finished", "archived", "all"];
/** "name", "client", "started", "size", or a count column's key. */
type SortKey = string;

const date = (value: string) => new Date(value).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
/** Not won jobs (closed by hand) and old Quoting jobs only show under All. */
const tabOf = (row: JobsTableRowJson): Exclude<Tab, "all"> | null =>
  row.status === "QUOTING" || row.status === "NOT_WON" ? null : row.archived ? "archived" : row.status === "ACTIVE" ? "active" : "finished";
const STAGE_WORD = { NEW: "New", QUOTED: "Quoted" } as const;
/** The Active filter's value for a stage ("stage:NEW"), next to the second statuses. */
const stageKey = (stage: "NEW" | "QUOTED") => `stage:${stage}`;
const STATUS_BADGE: Partial<Record<JobsTableRowJson["status"], string>> = { COMPLETED: "Finished", QUOTING: "Quoting", NOT_WON: "Not won" };
const TAB_WORD: Record<Tab, string> = { active: "Active", finished: "Finished", archived: "Archived", all: "All jobs" };
/** The Sort by choices in the Filters dialog. The table's headings can sort by more. */
const QUICK_SORTS = ["started", "name", "size"] as const;
/** Words sort A to Z first; numbers and dates biggest/newest first. */
const WORD_SORTS = ["name", "client", "address"];
const STARTED: { value: DateRangeChoice; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "fy", label: "This financial year" },
  { value: "custom", label: "Custom" },
];
/** The keys the page itself uses in the web address; the server's groups add theirs. */
const OWN_KEYS = ["tab", "status", "started", "from", "to", "sort", "dir"] as const;
const DEFAULTS = { tab: "active", sort: "started", dir: "desc" };
const sizeOf = (row: JobsTableRowJson) => (row.storage ? row.storage.originalBytes + row.storage.copyBytes : 0);
const shortDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export function JobsTable({
  rows,
  columns,
  showStorage,
  canCreate,
  filterGroups,
  scope,
}: {
  rows: JobsTableRowJson[];
  columns: { key: string; label: string }[];
  showStorage: boolean;
  canCreate: boolean;
  /** Client, Suburb, Money, Quote… with which jobs have each (projects/filters.ts). */
  filterGroups: FilterGroupData[];
  /** Keeps each business's remembered filters apart (the company id). */
  scope: string;
}) {
  const keys = useMemo(() => [...OWN_KEYS, ...filterGroups.map((group) => group.key)], [filterGroups]);
  const filters = useListFilters({ list: "jobs", scope, keys, defaults: DEFAULTS });
  const savedFilters = useSavedFilters("jobs");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const tab: Tab = (TABS as readonly string[]).includes(filters.get("tab")) ? (filters.get("tab") as Tab) : "active";
  const setTab = (value: Tab) => filters.set({ tab: value, status: null });
  const sort = { key: filters.get("sort") || "started", descending: filters.get("dir") !== "asc" };
  const setSort = (next: { key: SortKey; descending: boolean }) => filters.set({ sort: next.key, dir: next.descending ? "desc" : "asc" });
  const query = filters.search;
  const startedChoice = filters.get("started") as DateRangeChoice | "";
  const startedRange = useMemo(
    () => (startedChoice ? dateRange(startedChoice, new Date(), { from: filters.get("from"), to: filters.get("to") }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out from the params
    [startedChoice, filters.params.from?.[0], filters.params.to?.[0]],
  );

  const counts = {
    active: rows.filter((row) => tabOf(row) === "active").length,
    finished: rows.filter((row) => tabOf(row) === "finished").length,
    archived: rows.filter((row) => tabOf(row) === "archived").length,
    all: rows.length,
  };

  // New and Quoted, then the second statuses active jobs have, in a fixed order, with counts.
  const secondOptions = useMemo(() => {
    const found = new Map<string, { label: string; count: number }>();
    const add = (key: string, label: string) => {
      const entry = found.get(key) ?? { label, count: 0 };
      found.set(key, { ...entry, count: entry.count + 1 });
    };
    for (const row of rows) {
      if (tabOf(row) !== "active") continue;
      if (row.stage) add(stageKey(row.stage), STAGE_WORD[row.stage]);
      if (row.secondStatus) add(row.secondStatus.key, row.secondStatus.label);
    }
    const order = [stageKey("NEW"), stageKey("QUOTED"), "scheduled", "tentative", "toBook", "visitsDone"];
    return [...found].sort(([first], [other]) => order.indexOf(first) - order.indexOf(other)).map(([value, entry]) => ({ value, label: entry.label, count: entry.count }));
  }, [rows]);
  const second = filters.get("status") || "all";
  const secondFilter = tab === "active" && secondOptions.some((option) => option.value === second) ? second : "all";

  // Groups the server sent, only those with a choice to make.
  const groups = filterGroups;

  /** Rows passing everything but the search words and, if given, one group (for that group's counts). */
  const passes = (row: JobsTableRowJson, skip?: string) =>
    (tab === "all" || tabOf(row) === tab) &&
    (secondFilter === "all" || row.secondStatus?.key === secondFilter || (!!row.stage && stageKey(row.stage) === secondFilter)) &&
    (skip === "started" || !startedRange || inDateRange(row.startedAt, startedRange)) &&
    rowMatchesGroups(row.id, groups, filters.params, skip);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = rows.filter((row) => {
      if (!passes(row)) return false;
      if (!words.length) return true;
      const text = [row.jobNumber, row.name, row.clientName, row.siteName, row.address].filter(Boolean).join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const valueOf = (row: JobsTableRowJson): string | number => {
      if (sort.key === "name") return row.name.toLowerCase();
      if (sort.key === "client") return (row.clientName ?? "").toLowerCase();
      if (sort.key === "address") return row.address.toLowerCase();
      if (sort.key === "started") return row.startedAt;
      if (sort.key === "size") return sizeOf(row);
      return row.counts[sort.key] ?? 0;
    };
    return [...matching].sort((first, other) => {
      const firstValue = valueOf(first);
      const otherValue = valueOf(other);
      const order = firstValue < otherValue ? -1 : firstValue > otherValue ? 1 : 0;
      return sort.descending ? -order : order;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passes() reads the filters below
  }, [rows, query, sort.key, sort.descending, tab, secondFilter, startedRange, groups, filters.params]);

  /** Each choice's count in a group, with every other filter as it is. */
  const groupCounts = (key: string) => {
    const group = groups.find((entry) => entry.key === key);
    const result: Record<string, number> = {};
    if (!group) return result;
    for (const row of rows) {
      if (!passes(row, key)) continue;
      for (const value of group.matches[row.id] ?? []) result[value] = (result[value] ?? 0) + 1;
    }
    return result;
  };

  // What's filtered, as chips under the search box and the number on the Filters button. Sorting isn't a filter.
  const activeFilters: ActiveFilter[] = [];
  if (tab !== "active") activeFilters.push({ key: "tab", label: TAB_WORD[tab], clear: () => setTab("active") });
  if (secondFilter !== "all")
    activeFilters.push({ key: "status", label: secondOptions.find((option) => option.value === secondFilter)?.label ?? "Filtered", clear: () => filters.set({ status: null }) });
  if (startedRange) {
    const label =
      startedChoice === "custom"
        ? startedRange.from && startedRange.to
          ? `Started ${shortDate(startedRange.from)} – ${shortDate(startedRange.to)}`
          : startedRange.from
            ? `Started from ${shortDate(startedRange.from)}`
            : startedRange.to
              ? `Started up to ${shortDate(startedRange.to)}`
              : "Started: any time"
        : `Started ${STARTED.find((choice) => choice.value === startedChoice)?.label.toLowerCase() ?? ""}`;
    activeFilters.push({ key: "started", label, clear: () => filters.set({ started: null, from: null, to: null }) });
  }
  for (const group of groups) {
    const picked = filters.values(group.key);
    if (!picked.length) continue;
    const label = picked.length === 1 ? (group.options.find((option) => option.value === picked[0])?.label ?? group.title) : `${group.title}: ${picked.length}`;
    activeFilters.push({ key: group.key, label, clear: () => filters.set({ [group.key]: null }) });
  }
  const clearFilters = () => filters.clear(["sort", "dir"]);
  const quickSort = (QUICK_SORTS as readonly string[]).includes(sort.key) ? sort.key : "";
  // A name to start from when saving: what's on, "Unpaid · Brunswick".
  const suggestedName = activeFilters
    .map((filter) => filter.label)
    .join(" · ")
    .slice(0, 60);

  const totalSize = shown.reduce((total, row) => total + sizeOf(row), 0);
  // Numbers and dates start biggest/newest first; words start A to Z.
  const sortBy = (key: SortKey) => setSort(sort.key === key ? { key, descending: !sort.descending } : { key, descending: !WORD_SORTS.includes(key) });

  const header = (key: SortKey, label: string, numeric = false) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.descending ? "descending" : "ascending") : undefined} className={cn("p-0 font-semibold", numeric && "text-right")}>
      <button
        type="button"
        onClick={() => sortBy(key)}
        className={cn("inline-flex h-touch w-full items-center gap-1 px-3 whitespace-nowrap hover:text-foreground", numeric && "justify-end", sort.key === key ? "text-foreground" : "text-muted-foreground")}
      >
        {label}
        {sort.key === key && (sort.descending ? <ArrowDown className="size-3.5" aria-hidden /> : <ArrowUp className="size-3.5" aria-hidden />)}
      </button>
    </th>
  );

  // Until the address has been read, show nothing filtered wrongly.
  if (!filters.ready) return <PageHeader title="Jobs" />;

  return (
    <>
      <PageHeader
        title="Jobs"
        meta={showStorage && shown.length ? `${shown.length} job${shown.length === 1 ? "" : "s"} · ${formatBytes(totalSize)}` : `${shown.length} job${shown.length === 1 ? "" : "s"}`}
        actions={canCreate && <ActionButton icon={<Plus />} label="New job" onClick={() => (window.location.href = "/jobs/new")} />}
      />
      <Stack>
        <div className="flex items-center gap-2">
          <SearchInput label="Search jobs" placeholder="Job number, name, client or address" value={query} onChange={(event) => filters.setSearch(event.target.value)} className="min-w-0 flex-1" />
          <FilterButton count={activeFilters.length} onClick={() => setFiltersOpen(true)} />
        </div>
        <SavedFilterChips saved={savedFilters.saved} query={filters.query} onApply={filters.apply} />
        <FilterChips filters={activeFilters} onClearAll={clearFilters} />

        <Section flush>
          {shown.length === 0 ? (
            <EmptyState
              title={query || activeFilters.length ? "No jobs match" : tab === "active" ? "No active jobs" : "Nothing here yet"}
              action={
                canCreate &&
                !query &&
                !activeFilters.length && (
                  <a href="/jobs/new" className={buttonVariants({ variant: "outline" })}>
                    <Plus /> Start a job
                  </a>
                )
              }
            />
          ) : (
            <>
              <div className="md:hidden">
                <List>
                  {shown.map((row) => (
                    <li key={row.id}>
                      <a href={`/jobs/${row.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover">
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate font-semibold">{row.name}</span>
                            {row.archived ? (
                              <Badge variant="outline">Archived</Badge>
                            ) : STATUS_BADGE[row.status] ? (
                              <Badge variant="secondary">{STATUS_BADGE[row.status]}</Badge>
                            ) : (
                              <>
                                {row.stage && <StageChip word={STAGE_WORD[row.stage]} />}
                                {row.secondStatus && <SecondStatus status={row.secondStatus} />}
                              </>
                            )}
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-muted-foreground">{[row.jobNumber, row.clientName, row.address].filter(Boolean).join(" · ")}</span>
                          <RowChips>
                            {columns.some((column) => row.counts[column.key]) ? (
                              columns
                                .filter((column) => row.counts[column.key])
                                .map((column) => (
                                  <RowChip key={column.key}>
                                    {row.counts[column.key]} {column.label.toLowerCase()}
                                  </RowChip>
                                ))
                            ) : (
                              <RowChip>Started {date(row.startedAt)}</RowChip>
                            )}
                          </RowChips>
                        </span>
                        {row.storage && <span className="shrink-0 text-sm font-semibold tabular-nums">{formatBytes(sizeOf(row))}</span>}
                      </a>
                    </li>
                  ))}
                </List>
              </div>

              <Scroller axis="x" className="hidden md:block">
                <table className="w-full text-sm">
                  <thead className="border-b">
                    <tr className="text-left">
                      {header("name", "Job")}
                      {header("client", "Client")}
                      {header("address", "Address")}
                      {header("started", "Started")}
                      {columns.map((column) => header(column.key, column.label, true))}
                      {showStorage && header("size", "Size", true)}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shown.map((row) => (
                      <tr key={row.id} className="cursor-pointer hover:bg-hover" onClick={() => (window.location.href = `/jobs/${row.id}`)}>
                        <td className="max-w-72 px-3 py-2">
                          <a href={`/jobs/${row.id}`} className="block truncate font-semibold" onClick={(event) => event.stopPropagation()}>
                            {row.name}
                          </a>
                          <span className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="shrink-0 whitespace-nowrap">{row.jobNumber}</span>
                            {row.archived ? (
                              <Badge variant="outline">Archived</Badge>
                            ) : STATUS_BADGE[row.status] ? (
                              <Badge variant="secondary">{STATUS_BADGE[row.status]}</Badge>
                            ) : (
                              <>
                                {row.stage && <StageChip word={STAGE_WORD[row.stage]} />}
                                {row.secondStatus && <SecondStatus status={row.secondStatus} />}
                              </>
                            )}
                          </span>
                        </td>
                        <td className="max-w-48 truncate px-3 py-2">{row.clientName ?? <span className="text-muted-foreground">—</span>}</td>
                        <td className="max-w-64 truncate px-3 py-2 text-muted-foreground">{row.address}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{date(row.startedAt)}</td>
                        {columns.map((column) => (
                          <td key={column.key} className="px-3 py-2 text-right tabular-nums">
                            {row.counts[column.key] ?? 0}
                          </td>
                        ))}
                        {showStorage && (
                          <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums" title={row.storage ? `${formatBytes(row.storage.originalBytes)} uploaded, ${formatBytes(row.storage.copyBytes)} viewing copies` : undefined}>
                            {formatBytes(sizeOf(row))}
                            {row.storage?.unmeasured ? <span className="text-muted-foreground"> +</span> : null}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Scroller>
            </>
          )}
        </Section>
        {showStorage && <p className="px-1 text-xs text-muted-foreground">Size is what's uploaded plus Grid's viewing copies (thumbnails, plan tiles, page pictures). A + means some older copies are measured overnight.</p>}
      </Stack>

      <FiltersDialog
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onClearAll={clearFilters}
        canClear={activeFilters.length > 0}
        showLabel={`Show ${shown.length} job${shown.length === 1 ? "" : "s"}`}
        saving={{
          saved: savedFilters.saved,
          query: filters.query,
          canSave: activeFilters.length > 0,
          suggestedName,
          onApply: filters.apply,
          onSave: savedFilters.save,
          onRemove: savedFilters.remove,
        }}
      >
        <SelectFilter
          title="Show"
          value={tab}
          onChange={(value) => setTab(value as Tab)}
          options={[
            { value: "active", label: withCount("Active", counts.active) },
            { value: "finished", label: withCount("Finished", counts.finished) },
            ...(counts.archived ? [{ value: "archived", label: withCount("Archived", counts.archived) }] : []),
            { value: "all", label: withCount("All", counts.all) },
          ]}
        />

        {/* Active jobs by their stage and second status: New, Quoted, Scheduled, To be booked… */}
        {tab === "active" && secondOptions.length > 1 && (
          <SelectFilter
            title="Active jobs that are"
            value={secondFilter}
            onChange={(value) => filters.set({ status: value === "all" ? null : value })}
            options={[{ value: "all", label: withCount("All active", counts.active) }, ...secondOptions.map((option) => ({ value: option.value, label: withCount(option.label, option.count) }))]}
          />
        )}

        <SelectFilter
          title="Started"
          value={startedChoice}
          onChange={(value) => filters.set({ started: value || null, ...(value === "custom" ? {} : { from: null, to: null }) })}
          options={[{ value: "", label: "Any time" }, ...STARTED]}
        />
        {startedChoice === "custom" && (
          <div className="grid grid-cols-2 gap-2 sm:col-span-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">From</span>
              <Input type="date" value={filters.get("from")} max={filters.get("to") || undefined} onChange={(event) => filters.set({ from: event.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">To</span>
              <Input type="date" value={filters.get("to")} min={filters.get("from") || undefined} onChange={(event) => filters.set({ to: event.target.value })} />
            </label>
          </div>
        )}

        {/* Client, Suburb, Assigned to, Money, Quote, Loose ends, Lead source: from the server, in its order. */}
        {groups.map((group) => (
          <MultiSelectFilter
            key={group.key}
            group={group}
            picked={filters.values(group.key)}
            counts={groupCounts(group.key)}
            onToggle={(value) => filters.toggle(group.key, value)}
            onClear={() => filters.set({ [group.key]: null })}
          />
        ))}

        <SelectFilter
          title="Sort by"
          value={quickSort}
          placeholder="By a column"
          onChange={(key) => setSort({ key, descending: key !== "name" })}
          options={[
            { value: "started", label: "Newest" },
            { value: "name", label: "A to Z" },
            ...(showStorage ? [{ value: "size", label: "Biggest" }] : []),
          ]}
        />
      </FiltersDialog>
    </>
  );
}
