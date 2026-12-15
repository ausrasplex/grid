"use client";

// Quotes list (docs/quotations-block.md "Quotes list filters"), set out like
// the Jobs table and Sites list (Dec 2026): a search box with the Filters
// button on its right, saved filters and chips for what's filtered, and the
// same Filters dialog: Show (Open, Drafts, Sent, Won, Lost, All), Sent quotes
// that are (Not opened yet, Opened, Past valid date), Sent (this week, month,
// financial year or custom), then the server's groups (Client, Suburb,
// Assigned to and Lead source from each quote's job; Type and Value) and Sort
// by. Search runs on the server (it knows client names); the rest is worked
// out here so each choice shows its count. Filters live in the web address,
// the last ones are remembered on this device, and sets can be saved by name.

import { useEffect, useMemo, useState } from "react";
import { Plus, Upload } from "lucide-react";
import {
  ActionButton,
  Alert,
  Badge,
  EmptyState,
  FilterButton,
  FilterChips,
  FiltersDialog,
  Input,
  List,
  Loading,
  MultiSelectFilter,
  PageHeader,
  SavedFilterChips,
  SearchInput,
  Section,
  SelectFilter,
  Stack,
  buttonVariants,
  dateRange,
  inDateRange,
  rowMatchesGroups,
  useApi,
  useListFilters,
  useSavedFilters,
  withCount,
  type ActiveFilter,
  type DateRangeChoice,
  type FilterGroupData,
} from "@grid/ui";
import { formatMoney } from "../money";
import { StatusBadge } from "./StatusBadge";

export interface QuoteRowJson {
  id: string;
  number: string;
  title: string;
  clientName: string | null;
  siteAddress: string | null;
  status: string;
  totalCents: number;
  validUntil: string;
  sentAt: string | null;
  viewedAt: string | null;
  updatedAt: string;
  createdAt: string;
  /** Made outside Grid (an uploaded PDF). */
  uploaded?: boolean;
  projectId: string | null;
  variation: boolean;
}

export interface QuotesPageJson {
  rows: QuoteRowJson[];
  filters: FilterGroupData[];
}

type Tab = "open" | "draft" | "sent" | "won" | "lost" | "all";
const TABS: readonly Tab[] = ["open", "draft", "sent", "won", "lost", "all"];
const TAB_WORD: Record<Tab, string> = { open: "Open", draft: "Drafts", sent: "Sent", won: "Won", lost: "Lost", all: "All quotes" };
const STATUSES_OF: Record<Exclude<Tab, "all">, string[]> = {
  open: ["DRAFT", "SENT"],
  draft: ["DRAFT"],
  sent: ["SENT"],
  won: ["ACCEPTED"],
  lost: ["DECLINED", "EXPIRED", "WITHDRAWN", "VOID"],
};
const inTab = (row: QuoteRowJson, tab: Tab) => tab === "all" || STATUSES_OF[tab].includes(row.status);

/** Sent quotes by what's happened since: opened by the client, or past their valid date. */
type SentState = "notOpened" | "opened" | "pastValid";
const SENT_STATES: { value: SentState; label: string }[] = [
  { value: "notOpened", label: "Not opened yet" },
  { value: "opened", label: "Opened" },
  { value: "pastValid", label: "Past valid date" },
];
const pastValid = (row: QuoteRowJson) => row.status === "SENT" && new Date(row.validUntil) < new Date();
const hasSentState = (row: QuoteRowJson, state: SentState) =>
  row.status === "SENT" && (state === "pastValid" ? pastValid(row) : state === "opened" ? !!row.viewedAt : !row.viewedAt);

const SENT_RANGES: { value: DateRangeChoice; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "fy", label: "This financial year" },
  { value: "custom", label: "Custom" },
];
const SORTS = [
  { value: "recent", label: "Recently changed" },
  { value: "biggest", label: "Biggest" },
  { value: "validUntil", label: "Valid until (soonest)" },
  { value: "number", label: "Quote number" },
];
const DEFAULTS = { tab: "open", sort: "recent" };
const shortDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export function QuotesList({ initial, currency, locale, canCreate, scope }: { initial: QuotesPageJson; currency: string; locale: string; canCreate: boolean; scope: string }) {
  // Every key in the address is a filter: the groups arrive with the quotes.
  const filters = useListFilters({ list: "quotes", scope, defaults: DEFAULTS });
  const savedFilters = useSavedFilters("quotes");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(filters.search.trim()), 250);
    return () => clearTimeout(timer);
  }, [filters.search]);

  // With no search the page already has every quote; a search asks the server (it knows client names).
  const searched = useApi<QuotesPageJson>(filters.ready && query ? `/quotes/list?q=${encodeURIComponent(query)}` : null);
  const page = query ? searched.data : initial;
  const rows = useMemo(() => page?.rows ?? [], [page]);
  const groups = useMemo(() => page?.filters ?? [], [page]);

  const tab: Tab = (TABS as readonly string[]).includes(filters.get("tab")) ? (filters.get("tab") as Tab) : "open";
  const setTab = (value: Tab) => filters.set({ tab: value, sent: null });
  const sentStateValue = filters.get("sent") as SentState | "";
  const sentState = (tab === "open" || tab === "sent" || tab === "all") && SENT_STATES.some((state) => state.value === sentStateValue) ? (sentStateValue as SentState) : null;
  const rangeChoice = filters.get("sentOn") as DateRangeChoice | "";
  const sentRange = useMemo(
    () => (rangeChoice ? dateRange(rangeChoice, new Date(), { from: filters.get("from"), to: filters.get("to") }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out from the params
    [rangeChoice, filters.params.from?.[0], filters.params.to?.[0]],
  );
  const sort = filters.get("sort") || "recent";

  const counts = Object.fromEntries(TABS.map((value) => [value, rows.filter((row) => inTab(row, value)).length])) as Record<Tab, number>;

  /** Passes everything but, if given, one group (for that group's counts). */
  const passes = (row: QuoteRowJson, skip?: string) =>
    inTab(row, tab) &&
    (skip === "sent" || !sentState || hasSentState(row, sentState)) &&
    (skip === "sentOn" || !sentRange || (!!row.sentAt && inDateRange(row.sentAt, sentRange))) &&
    rowMatchesGroups(row.id, groups, filters.params, skip);

  const shown = useMemo(() => {
    const matching = rows.filter((row) => passes(row));
    const time = (value: string | null) => (value ? new Date(value).getTime() : 0);
    return [...matching].sort((first, other) => {
      if (sort === "biggest") return other.totalCents - first.totalCents;
      if (sort === "validUntil") return time(first.validUntil) - time(other.validUntil);
      if (sort === "number") return other.number.localeCompare(first.number, "en-AU", { numeric: true });
      return time(other.updatedAt) - time(first.updatedAt);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passes() reads the filters below
  }, [rows, groups, tab, sentState, sentRange, sort, filters.params]);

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
  const sentStateCounts = Object.fromEntries(SENT_STATES.map((state) => [state.value, rows.filter((row) => passes(row, "sent") && hasSentState(row, state.value)).length]));

  // What's filtered, as chips under the search box and the number on the Filters button. Sorting isn't a filter.
  const activeFilters: ActiveFilter[] = [];
  if (tab !== "open") activeFilters.push({ key: "tab", label: TAB_WORD[tab], clear: () => setTab("open") });
  if (sentState) activeFilters.push({ key: "sent", label: SENT_STATES.find((state) => state.value === sentState)!.label, clear: () => filters.set({ sent: null }) });
  if (sentRange) {
    const label =
      rangeChoice === "custom"
        ? sentRange.from && sentRange.to
          ? `Sent ${shortDate(sentRange.from)} – ${shortDate(sentRange.to)}`
          : sentRange.from
            ? `Sent from ${shortDate(sentRange.from)}`
            : sentRange.to
              ? `Sent up to ${shortDate(sentRange.to)}`
              : "Sent: any time"
        : `Sent ${SENT_RANGES.find((choice) => choice.value === rangeChoice)?.label.toLowerCase() ?? ""}`;
    activeFilters.push({ key: "sentOn", label, clear: () => filters.set({ sentOn: null, from: null, to: null }) });
  }
  for (const group of groups) {
    const picked = filters.values(group.key);
    if (!picked.length) continue;
    const label = picked.length === 1 ? (group.options.find((option) => option.value === picked[0])?.label ?? group.title) : `${group.title}: ${picked.length}`;
    activeFilters.push({ key: group.key, label, clear: () => filters.set({ [group.key]: null }) });
  }
  const clearFilters = () => filters.clear(["sort"]);
  const suggestedName = activeFilters
    .map((filter) => filter.label)
    .join(" · ")
    .slice(0, 60);

  const waiting = shown.filter((row) => row.status === "SENT").reduce((total, row) => total + row.totalCents, 0);
  const loaded = filters.ready && !(query && searched.loading && !searched.data);

  return (
    <>
      <PageHeader
        title="Quotes"
        meta={
          loaded
            ? [`${shown.length} quote${shown.length === 1 ? "" : "s"}`, waiting > 0 ? `${formatMoney(waiting, currency, locale)} waiting for an answer` : null].filter(Boolean).join(" · ")
            : undefined
        }
        actions={
          canCreate && (
            <>
              <ActionButton variant="outline" icon={<Upload />} label="Upload a quote" onClick={() => (window.location.href = "/quotes/upload")} />
              <ActionButton icon={<Plus />} label="New quote" onClick={() => (window.location.href = "/quotes/new")} />
            </>
          )
        }
      />
      <Stack>
        <div className="flex items-center gap-2">
          <SearchInput label="Search quotes" placeholder="Number, job, client or address" value={filters.search} onChange={(event) => filters.setSearch(event.target.value)} className="min-w-0 flex-1" />
          <FilterButton count={activeFilters.length} onClick={() => setFiltersOpen(true)} />
        </div>
        <SavedFilterChips saved={savedFilters.saved} query={filters.query} onApply={filters.apply} />
        <FilterChips filters={activeFilters} onClearAll={clearFilters} />

        {!loaded ? (
          <Loading rows={4} />
        ) : searched.error && query ? (
          <Alert variant="error">{searched.error}</Alert>
        ) : (
          <Section flush>
            {shown.length === 0 ? (
              <EmptyState
                title={query || activeFilters.length > (tab === "open" ? 0 : 1) ? "No quotes match" : tab === "open" ? "No open quotes" : "Nothing here yet"}
                action={
                  canCreate &&
                  !query &&
                  !activeFilters.length && (
                    <a href="/quotes/new" className={buttonVariants({ variant: "outline" })}>
                      <Plus /> Write a quote
                    </a>
                  )
                }
              >
                {activeFilters.length > (tab === "open" ? 0 : 1) ? "Take a filter off to see more quotes." : undefined}
              </EmptyState>
            ) : (
              <List>
                {shown.map((row) => (
                  <li key={row.id}>
                    <a href={`/quotes/${row.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-2.5 hover:bg-hover active:bg-hover sm:px-5">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-semibold">{row.title}</span>
                          <StatusBadge status={row.status} viewed={!!row.viewedAt} />
                          {pastValid(row) && <Badge variant="warning">Past valid date</Badge>}
                        </span>
                        <span className="block truncate text-sm text-muted-foreground">
                          {[row.number, row.uploaded ? "PDF" : null, row.clientName, row.siteAddress].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{formatMoney(row.totalCents, currency, locale)}</span>
                    </a>
                  </li>
                ))}
              </List>
            )}
          </Section>
        )}
      </Stack>

      <FiltersDialog
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        onClearAll={clearFilters}
        canClear={activeFilters.length > 0}
        showLabel={`Show ${shown.length} quote${shown.length === 1 ? "" : "s"}`}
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
          options={TABS.filter((value) => value !== "lost" || counts.lost || tab === "lost").map((value) => ({ value, label: withCount(value === "all" ? "All" : TAB_WORD[value], counts[value]) }))}
        />

        {/* Sent quotes by what's happened since. */}
        {(tab === "open" || tab === "sent" || tab === "all") && counts.sent > 0 && (
          <SelectFilter
            title="Sent quotes that are"
            value={sentState ?? ""}
            onChange={(value) => filters.set({ sent: value || null })}
            options={[{ value: "", label: "Any" }, ...SENT_STATES.map((state) => ({ value: state.value, label: withCount(state.label, sentStateCounts[state.value]) }))]}
          />
        )}

        <SelectFilter
          title="Sent"
          value={rangeChoice}
          onChange={(value) => filters.set({ sentOn: value || null, ...(value === "custom" ? {} : { from: null, to: null }) })}
          options={[{ value: "", label: "Any time" }, ...SENT_RANGES]}
        />
        {rangeChoice === "custom" && (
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

        {/* Client, Suburb, Assigned to, Lead source (from the job), Type, Value: from the server, in its order. */}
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

        <SelectFilter title="Sort by" value={sort} onChange={(value) => filters.set({ sort: value })} options={SORTS} />
      </FiltersDialog>
    </>
  );
}
