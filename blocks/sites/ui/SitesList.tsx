"use client";

// Sites list (docs/navigation.md §4), set out like the Jobs table (Dec 2026):
// a search box with the Filters button on its right, saved filters and chips
// for what's filtered, and the Filters dialog with Saved filters, Show
// (Active · Mine · Archived · All), Sites that are (Managed or Homes), then
// the server's groups (Suburb, Client, Last job, Site notes, Buildings &
// levels: this Block's and others' through the core `siteFilters` hook) and
// Sort by. Cards on a phone; a table with headings to sort by from tablet up.
// Search runs on the server (it knows each site's clients); the tabs, groups
// and sorting are worked out here so each choice shows its count. Each filter
// is a drop-down; Save sits beside the dialog's close button. Filters
// live in the web address, the last ones are remembered on this device, and
// sets can be saved by name, all as on Jobs.

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  ActionButton,
  Alert,
  Badge,
  EmptyState,
  FilterButton,
  FilterChips,
  MultiSelectFilter,
  FiltersDialog,
  Icon,
  List,
  Loading,
  PageHeader,
  RowIcon,
  SavedFilterChips,
  Scroller,
  SearchInput,
  Section,
  SelectFilter,
  Stack,
  cn,
  rowMatchesGroups,
  useApi,
  useListFilters,
  useSavedFilters,
  withCount,
  type ActiveFilter,
  type FilterGroupData,
} from "@grid/ui";
import type { SiteListRow, SitesTab } from "../service";

type Row = Omit<SiteListRow, "archivedAt" | "lastOpenedAt" | "lastActivityAt"> & { archivedAt: string | null; lastOpenedAt: string | null; lastActivityAt: string };
type Kind = "all" | Row["kind"];
/** "recent", "name", "address", "activeJobs", "totalJobs", "buildings" or "opened". */
type SortKey = string;

const date = (value: string) => new Date(value).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

const TABS: readonly SitesTab[] = ["active", "mine", "archived", "all"];
const TAB_WORD: Record<SitesTab, string> = { active: "Active", mine: "Mine", archived: "Archived", all: "All sites" };
const KINDS: readonly Kind[] = ["all", "MANAGED", "PRIVATE"];
const KIND_WORD: Record<Row["kind"], string> = { MANAGED: "Managed", PRIVATE: "Homes" };
/** The Sort by choices in the Filters dialog. The table's headings can sort by more. */
const QUICK_SORTS = ["recent", "name", "totalJobs"] as const;
/** Words sort A to Z first; numbers and dates biggest/newest first. */
const WORD_SORTS = ["name", "address"];
const DEFAULTS = { tab: "active", kind: "all", sort: "recent", dir: "desc" };

const inTab = (row: Row, tab: SitesTab) =>
  tab === "all" ? true : tab === "archived" ? !!row.archivedAt : !row.archivedAt && (tab === "active" || row.mine);
const time = (value: string | null) => (value ? new Date(value).getTime() : 0);

export function SitesList({ solo, canCreateJob, canCreateSite, scope }: { solo: boolean; canCreateJob: boolean; canCreateSite: boolean; scope: string }) {
  // Every key in the address is a filter: the groups arrive with the sites.
  const filters = useListFilters({ list: "sites", scope, defaults: DEFAULTS });
  const savedFilters = useSavedFilters("sites");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");

  const fromAddress = filters.get("tab") as SitesTab;
  const tab: SitesTab = TABS.includes(fromAddress) && !(solo && fromAddress === "mine") ? fromAddress : "active";
  const setTab = (value: SitesTab) => filters.set({ tab: value });
  const kind: Kind = KINDS.includes(filters.get("kind") as Kind) ? (filters.get("kind") as Kind) : "all";
  const sort = { key: filters.get("sort") || "recent", descending: filters.get("dir") !== "asc" };
  const setSort = (next: { key: SortKey; descending: boolean }) => filters.set({ sort: next.key, dir: next.descending ? "desc" : "asc" });

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(filters.search.trim()), 200);
    return () => clearTimeout(timer);
  }, [filters.search]);

  // Every site matching the search, with its groups; the tabs are counted and picked here. Waits until the address has been read.
  const { data, error, loading } = useApi<{ rows: Row[]; filters: FilterGroupData[] }>(filters.ready ? `/sites/list${query ? `?q=${encodeURIComponent(query)}` : ""}` : null);
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const groups = useMemo(() => data?.filters ?? [], [data]);

  const counts = {
    active: rows.filter((row) => inTab(row, "active")).length,
    mine: rows.filter((row) => inTab(row, "mine")).length,
    archived: rows.filter((row) => inTab(row, "archived")).length,
    all: rows.length,
  };

  /** Passes everything but, if given, one group (for that group's counts). */
  const passes = (row: Row, skip?: string) =>
    inTab(row, tab) && (skip === "kind" || kind === "all" || row.kind === kind) && rowMatchesGroups(row.id, groups, filters.params, skip);

  // Managed and Homes in this tab, with counts. Only offered when the tab has both.
  const kindOptions = (["MANAGED", "PRIVATE"] as const)
    .map((value) => ({ value, label: KIND_WORD[value], count: rows.filter((row) => passes(row, "kind") && row.kind === value).length }))
    .filter((option) => option.count > 0 || kind === option.value);
  const kindFilter: Kind = kind;

  const shown = useMemo(() => {
    const matching = rows.filter((row) => passes(row));
    // Most recently opened first, then the most recent job activity (as the server sends them).
    const recentOrder = (first: Row, other: Row) => time(first.lastOpenedAt) - time(other.lastOpenedAt) || time(first.lastActivityAt) - time(other.lastActivityAt);
    const valueOf = (row: Row): string | number => {
      if (sort.key === "name") return row.name.toLowerCase();
      if (sort.key === "address") return row.address.toLowerCase();
      if (sort.key === "activeJobs") return row.activeJobs;
      if (sort.key === "totalJobs") return row.totalJobs;
      if (sort.key === "buildings") return row.buildings;
      if (sort.key === "opened") return time(row.lastOpenedAt);
      return 0;
    };
    return [...matching].sort((first, other) => {
      let order: number;
      if (sort.key === "recent") order = recentOrder(first, other);
      else {
        const firstValue = valueOf(first);
        const otherValue = valueOf(other);
        order = firstValue < otherValue ? -1 : firstValue > otherValue ? 1 : 0;
      }
      return sort.descending ? -order : order;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passes() reads the filters below
  }, [rows, groups, tab, kind, sort.key, sort.descending, filters.params]);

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
  if (kindFilter !== "all") activeFilters.push({ key: "kind", label: KIND_WORD[kindFilter], clear: () => filters.set({ kind: null }) });
  for (const group of groups) {
    const picked = filters.values(group.key);
    if (!picked.length) continue;
    const label = picked.length === 1 ? (group.options.find((option) => option.value === picked[0])?.label ?? group.title) : `${group.title}: ${picked.length}`;
    activeFilters.push({ key: group.key, label, clear: () => filters.set({ [group.key]: null }) });
  }
  const clearFilters = () => filters.clear(["sort", "dir"]);
  const quickSort = (QUICK_SORTS as readonly string[]).includes(sort.key) ? sort.key : "";
  const suggestedName = activeFilters
    .map((filter) => filter.label)
    .join(" · ")
    .slice(0, 60);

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

  const tabs: { value: SitesTab; label: string; count: number }[] = [
    { value: "active", label: "Active", count: counts.active },
    // "Mine" only means something once there's a team.
    ...(solo ? [] : [{ value: "mine" as const, label: "Mine", count: counts.mine }]),
    ...(counts.archived || tab === "archived" ? [{ value: "archived" as const, label: "Archived", count: counts.archived }] : []),
    { value: "all", label: "All", count: counts.all },
  ];

  const loaded = filters.ready && !(loading && !data);

  return (
    <>
      <PageHeader
        title="Sites"
        meta={loaded && !error ? `${shown.length} site${shown.length === 1 ? "" : "s"}` : undefined}
        actions={
          <>
            {/* Sole traders too: set a site out before its first job (decided Nov 2026). */}
            {canCreateSite && (
              <ActionButton variant="outline" icon={<Icon name="building" />} label="New site" onClick={() => (window.location.href = "/sites/new")} />
            )}
            {canCreateJob && <ActionButton icon={<Icon name="plus" />} label="New job" onClick={() => (window.location.href = "/jobs/new")} />}
          </>
        }
      />
      <Stack>
        <div className="flex items-center gap-2">
          <SearchInput
            label="Search sites"
            placeholder="Address, client or site name"
            value={filters.search}
            onChange={(event) => filters.setSearch(event.target.value)}
            className="min-w-0 flex-1"
          />
          <FilterButton count={activeFilters.length} onClick={() => setFiltersOpen(true)} />
        </div>
        <SavedFilterChips saved={savedFilters.saved} query={filters.query} onApply={filters.apply} />
        <FilterChips filters={activeFilters} onClearAll={clearFilters} />

        {!loaded ? (
          <Loading rows={4} />
        ) : error ? (
          <Alert variant="error">{error}</Alert>
        ) : !shown.length ? (
          <Section flush>
            <EmptyState title={query || activeFilters.length > (tab === "active" ? 0 : 1) ? "No sites match that" : tab === "archived" ? "Nothing archived yet" : "No sites yet"}>
              {query
                ? "Try part of the street name or the client's surname."
                : activeFilters.length > (tab === "active" ? 0 : 1)
                  ? "Take a filter off to see more sites."
                  : tab === "archived"
                    ? "A site moves here by itself when its last job is finished."
                    : canCreateSite
                      ? "Start a job with an address and its site appears here, or add a site first with New site."
                      : "Start a job with an address and its site appears here."}
            </EmptyState>
          </Section>
        ) : (
          <Section flush>
            {/* Phone: cards. */}
            <div className="md:hidden">
              <List>
                {shown.map((site) => (
                  <li key={site.id}>
                    <a href={`/sites/${site.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-3 transition-colors hover:bg-hover active:bg-hover sm:px-5">
                      <RowIcon>
                        <Icon name={site.kind === "MANAGED" ? "building" : "home"} />
                      </RowIcon>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-semibold">{site.name}</span>
                          {site.kind === "MANAGED" && <Badge>Managed</Badge>}
                          {site.archivedAt && tab !== "archived" && <Badge variant="outline">Archived</Badge>}
                        </span>
                        <span className="block truncate text-sm text-muted-foreground">
                          {site.archivedAt
                            ? `Archived ${date(site.archivedAt)} · ${site.totalJobs} earlier job${site.totalJobs === 1 ? "" : "s"}`
                            : `${site.activeJobs} active job${site.activeJobs === 1 ? "" : "s"}${site.address !== site.name ? ` · ${site.address}` : ""}`}
                        </span>
                      </span>
                      <Icon name="chevron-right" className="size-5 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </List>
            </div>

            {/* Tablet up: a table, tap a heading to sort. */}
            <Scroller axis="x" className="hidden md:block">
              <table className="w-full text-sm">
                <thead className="border-b">
                  <tr className="text-left">
                    {header("name", "Site")}
                    {header("address", "Address")}
                    {header("activeJobs", "Active jobs", true)}
                    {header("totalJobs", "Jobs", true)}
                    {header("buildings", "Buildings", true)}
                    {header("opened", "Last opened")}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((site) => (
                    <tr key={site.id} className="cursor-pointer hover:bg-hover" onClick={() => (window.location.href = `/sites/${site.id}`)}>
                      <td className="max-w-72 px-3 py-2">
                        <a href={`/sites/${site.id}`} className="flex items-center gap-2" onClick={(event) => event.stopPropagation()}>
                          <Icon name={site.kind === "MANAGED" ? "building" : "home"} className="size-4 shrink-0 text-muted-foreground" />
                          <span className="truncate font-semibold">{site.name}</span>
                        </a>
                        {(site.kind === "MANAGED" || site.archivedAt) && (
                          <span className="flex items-center gap-2 text-xs text-muted-foreground">
                            {site.kind === "MANAGED" && <Badge>Managed</Badge>}
                            {site.archivedAt && <Badge variant="outline">Archived {date(site.archivedAt)}</Badge>}
                          </span>
                        )}
                      </td>
                      <td className="max-w-64 truncate px-3 py-2 text-muted-foreground">{site.address}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{site.activeJobs}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{site.totalJobs}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{site.buildings}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{site.lastOpenedAt ? date(site.lastOpenedAt) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroller>
          </Section>
        )}
      </Stack>

      <FiltersDialog
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onClearAll={clearFilters}
        canClear={activeFilters.length > 0}
        showLabel={`Show ${shown.length} site${shown.length === 1 ? "" : "s"}`}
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
        <SelectFilter title="Show" value={tab} onChange={(value) => setTab(value as SitesTab)} options={tabs.map((entry) => ({ value: entry.value, label: withCount(entry.label, entry.count) }))} />

        {kindOptions.length > 1 && (
          <SelectFilter
            title="Sites that are"
            value={kindFilter}
            onChange={(value) => filters.set({ kind: value })}
            options={[
              { value: "all", label: withCount("All", kindOptions.reduce((total, option) => total + option.count, 0)) },
              ...kindOptions.map((option) => ({ value: option.value, label: withCount(option.label, option.count) })),
            ]}
          />
        )}

        {/* Suburb, Client, Last job, Site notes, Buildings & levels: from the server, in its order. */}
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
            { value: "recent", label: "Recent" },
            { value: "name", label: "A to Z" },
            { value: "totalJobs", label: "Most jobs" },
          ]}
        />
      </FiltersDialog>
    </>
  );
}
