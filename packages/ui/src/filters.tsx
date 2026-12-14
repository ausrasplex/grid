"use client";

// Filters for a list page (Jobs, Sites; Dec 2026): a square icon button on
// the right of the search box opens the Filters dialog, a dot of a number on
// the button says how many filters are on, and chips under the search box
// show each one with an X to take it off. One look for every list that has
// them. A bottom sheet on phones, a centred dialog from tablet up.
//
// The filters live in the web address (/jobs?tab=finished&money=overdue), so
// a filtered list can be bookmarked or used as a Home shortcut; the last ones
// used are remembered on this device for when the page opens with none; and a
// person can save a set under a name, kept in Grid (/api/companies/current/
// saved-filters) and shown as chips to put back on with one tap.

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Bookmark, BookmarkPlus, Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "./components/button";
import { Input } from "./components/input";
import { NativeSelect, type SelectOption } from "./components/native-select";
import { Sheet, SheetContent } from "./components/sheet";
import { Scroller } from "./scroller";
import { api, useApi } from "./api";
import { cn } from "./lib/utils";
import { paramsToQuery, queryToParams, type FilterGroupData, type FilterParams } from "./lib/list-filters";

export { paramsToQuery, queryToParams, rowMatchesGroups, dateRange, inDateRange, isoDate, type FilterGroupData, type FilterParams, type DateRangeChoice } from "./lib/list-filters";

/** One filter that's on, as a chip: "Finished", "Scheduled". */
export interface ActiveFilter {
  key: string;
  label: string;
  clear: () => void;
}

/** The Filters icon button, sat inline on the right of a search box. */
export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Button variant="outline" size="icon" onClick={onClick} aria-label={count ? `Filters, ${count} on` : "Filters"} title="Filters" className="relative">
      <SlidersHorizontal aria-hidden />
      {count > 0 && (
        <span aria-hidden className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">
          {count}
        </span>
      )}
    </Button>
  );
}

/** What the Filters dialog needs for saving: the person's saved sets and what's on now. */
export interface FiltersSaving {
  saved: SavedFilter[];
  /** The filters on now, as saved ("tab=finished&money=overdue"). */
  query: string;
  /** Something is on to save. */
  canSave: boolean;
  /** "Unpaid · Brunswick": what's on, as a starting name. */
  suggestedName: string;
  onApply: (query: string) => void;
  onSave: (name: string, query: string) => Promise<unknown>;
  onRemove: (id: string) => Promise<unknown>;
}

/**
 * The Filters dialog: an icon-only Save beside the close button (filled when
 * what's on is already saved, then it offers Delete), Saved filters as a
 * drop-down, then each filter as a drop-down, two to a row from tablet up.
 * Clear all and a Show N button pinned at the bottom.
 */
export function FiltersDialog({
  open,
  onOpenChange,
  onClearAll,
  canClear,
  showLabel,
  saving,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClearAll: () => void;
  /** False when everything is already at its default. */
  canClear: boolean;
  /** "Show 12 jobs". */
  showLabel: string;
  saving?: FiltersSaving;
  children: ReactNode;
}) {
  /** The row under the title: naming a new saved filter, or the one that's on (to delete). */
  const [panel, setPanel] = useState<"name" | "saved" | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const matching = saving?.saved.find((entry) => entry.query === saving.query) ?? null;

  // A new set of filters closes whatever the row was showing.
  useEffect(() => {
    setPanel(null);
    setError(null);
  }, [saving?.query, open]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setPanel(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const saveButton = saving && (
    <Button
      variant="ghost"
      size="icon"
      className="rounded-full"
      disabled={!matching && !saving.canSave}
      aria-label={matching ? `Saved as ${matching.name}` : "Save these filters"}
      title={matching ? `Saved as ${matching.name}` : saving.canSave ? "Save these filters" : "Pick some filters to save"}
      aria-pressed={panel !== null}
      onClick={() => {
        if (panel) return setPanel(null);
        if (matching) return setPanel("saved");
        setName(saving.suggestedName);
        setPanel("name");
      }}
    >
      {matching ? <Bookmark aria-hidden className="fill-current text-primary" /> : <BookmarkPlus aria-hidden />}
    </Button>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Filters"
        desktop="dialog"
        // Escape with a filter drop-down open closes just the drop-down (both hear the key).
        onEscapeKeyDown={(event) => {
          if (document.querySelector('[data-filter-dropdown][data-state="open"]')) event.preventDefault();
        }}
        headerActions={saveButton}
        footer={
          <div className="flex w-full items-center gap-3">
            <Button variant="ghost" onClick={onClearAll} disabled={!canClear} className="flex-none">
              Clear all
            </Button>
            <Button size="lg" className="flex-1" onClick={() => onOpenChange(false)}>
              {showLabel}
            </Button>
          </div>
        }
      >
        <div className="grid gap-x-3 gap-y-4 px-2 pb-2 sm:grid-cols-2">
          {saving && panel === "name" && (
            <form
              className="flex items-center gap-2 sm:col-span-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run(() => saving.onSave(name.trim(), saving.query));
              }}
            >
              <Input aria-label="Name for these filters" placeholder="Name, e.g. Unpaid in Brunswick" value={name} maxLength={60} autoFocus onChange={(event) => setName(event.target.value)} />
              <Button type="submit" disabled={busy || !name.trim()}>
                Save
              </Button>
            </form>
          )}
          {saving && panel === "saved" && matching && (
            <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-4 py-2 sm:col-span-2">
              <span className="min-w-0 truncate text-sm">
                Saved as <strong>{matching.name}</strong>
              </span>
              <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => void run(() => saving.onRemove(matching.id))}>
                Delete
              </Button>
            </div>
          )}
          {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
          {saving && saving.saved.length > 0 && (
            <SelectFilter
              title="Saved filters"
              wide
              value={matching?.id ?? ""}
              placeholder="Choose a saved filter"
              options={[...(matching ? [{ value: "", label: "None" }] : []), ...saving.saved.map((entry) => ({ value: entry.id, label: entry.name }))]}
              onChange={(id) => saving.onApply(saving.saved.find((entry) => entry.id === id)?.query ?? "")}
            />
          )}
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A titled filter inside the Filters dialog ("Show", "Sort by"). `wide` takes the whole row from tablet up. */
export function FilterGroup({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-1.5", wide && "sm:col-span-2")}>
      <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** A one-choice filter as a drop-down (Show, Started, Sort by). */
export function SelectFilter({
  title,
  value,
  options,
  onChange,
  placeholder,
  wide,
}: {
  title: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  wide?: boolean;
}) {
  return (
    <FilterGroup title={title} wide={wide}>
      <NativeSelect aria-label={title} value={value} options={options} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </FilterGroup>
  );
}

/** "Unpaid (3)": a choice's label with its count. */
export const withCount = (label: string, count?: number) => (count === undefined ? label : `${label} (${count})`);

/** What's filtered, each quick to take off, with Clear all when there's more than one. */
export function FilterChips({ filters, onClearAll }: { filters: ActiveFilter[]; onClearAll: () => void }) {
  if (!filters.length) return null;
  return (
    <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filters on">
      {filters.map((filter) => (
        <button
          key={filter.key}
          type="button"
          onClick={filter.clear}
          aria-label={`Take off ${filter.label}`}
          className={cn("flex h-touch shrink-0 items-center gap-1.5 rounded-full bg-primary/15 pr-3 pl-4 text-sm font-semibold whitespace-nowrap text-foreground hover:bg-primary/25")}
        >
          {filter.label}
          <X aria-hidden className="size-4" />
        </button>
      ))}
      {filters.length > 1 && (
        <button type="button" onClick={onClearAll} className="flex h-touch shrink-0 items-center px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground">
          Clear all
        </button>
      )}
    </Scroller>
  );
}

// ---------------------------------------------------------------------
// Filter state: the web address, remembered on this device
// ---------------------------------------------------------------------

/** The search words' key in the web address (never saved or remembered). */
const SEARCH_KEY = "q";

export interface ListFilters {
  /** The address has been read: render the list (until then it would flash the defaults). */
  ready: boolean;
  /** Every filter on, as the web address has them (defaults left out). */
  params: FilterParams;
  /** One value: the first picked, else the default ("active"). */
  get: (key: string) => string;
  /** Every value picked for a group. */
  values: (key: string) => string[];
  /** Change some keys; null, "", [] or the default takes the key off. */
  set: (changes: Record<string, string | string[] | null>) => void;
  /** Pick or unpick one value of a group. */
  toggle: (key: string, value: string) => void;
  /** Take every filter off, keeping these keys (sorting). */
  clear: (keep?: string[]) => void;
  /** The filters as one line for saving ("tab=finished&money=overdue"), sorting included. */
  query: string;
  /** Put saved filters back on. */
  apply: (query: string) => void;
  /** The search box's words, kept in the address as ?q= too. */
  search: string;
  setSearch: (words: string) => void;
}

/**
 * Filters for one list. `keys` are every key it uses (left out: every key in
 * the address but the search words, for a list whose groups load later);
 * `defaults` the values
 * that need no mention (tab "active", sort "started"). `scope` keeps each
 * business's remembered filters apart (the company id).
 */
export function useListFilters({ list, scope, keys, defaults }: { list: string; scope: string; keys?: readonly string[]; defaults: Record<string, string> }): ListFilters {
  const [params, setParams] = useState<FilterParams>({});
  const [search, setSearch] = useState("");
  const [ready, setReady] = useState(false);
  const storageKey = `grid.filters.${list}.${scope}`;

  // Opening the page: the address wins (a bookmark, a shared link, Back);
  // with nothing there, the filters last used on this device.
  useEffect(() => {
    const fromAddress = queryToParams(window.location.search, keys);
    let start = fromAddress;
    if (!Object.keys(fromAddress).length) {
      try {
        start = queryToParams(window.localStorage.getItem(storageKey) ?? "", keys);
      } catch {
        // Storage can be off (private browsing): just start with the defaults.
      }
    }
    setParams(start);
    setSearch(new URLSearchParams(window.location.search).get(SEARCH_KEY) ?? "");
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);

  // Keep the address in step (replaced, not a new history entry) and remember them.
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    for (const key of keys ? [...keys, SEARCH_KEY] : [...new Set(url.searchParams.keys())]) url.searchParams.delete(key);
    for (const [key, values] of Object.entries(params)) for (const value of values) url.searchParams.append(key, value);
    if (search.trim()) url.searchParams.set(SEARCH_KEY, search.trim());
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    try {
      window.localStorage.setItem(storageKey, paramsToQuery(params));
    } catch {
      // Not remembered this time; the address still has them.
    }
  }, [ready, params, search, keys, storageKey]);

  const set = useCallback(
    (changes: Record<string, string | string[] | null>) =>
      setParams((current) => {
        const next = { ...current };
        for (const [key, change] of Object.entries(changes)) {
          const values = change === null ? [] : Array.isArray(change) ? change.filter(Boolean) : change ? [change] : [];
          if (!values.length || (values.length === 1 && values[0] === defaults[key])) delete next[key];
          else next[key] = [...new Set(values)];
        }
        return next;
      }),
    [defaults],
  );

  return {
    ready,
    params,
    get: (key) => params[key]?.[0] ?? defaults[key] ?? "",
    values: (key) => params[key] ?? [],
    set,
    toggle: (key, value) => {
      const picked = params[key] ?? [];
      set({ [key]: picked.includes(value) ? picked.filter((existing) => existing !== value) : [...picked, value] });
    },
    clear: (keep = []) => setParams((current) => Object.fromEntries(Object.entries(current).filter(([key]) => keep.includes(key)))),
    query: paramsToQuery(params),
    apply: (query) => setParams(queryToParams(query, keys)),
    search,
    setSearch,
  };
}

// ---------------------------------------------------------------------
// Choosing in a group: a drop-down with tick boxes
// ---------------------------------------------------------------------

/** Past this many choices the drop-down gets a box to find one ("Clients"). */
const FIND_FROM = 9;

/**
 * A group's choices as a drop-down with tick boxes, any number picked. Each
 * shows how many rows it would give with the other filters as they are.
 * The box says what's picked: "Any", "Unpaid", "Unpaid, Overdue", "3 picked".
 * Long groups (clients, suburbs) get a find box.
 */
export function MultiSelectFilter({
  group,
  picked,
  counts,
  onToggle,
  onClear,
  wide,
}: {
  group: FilterGroupData;
  picked: string[];
  counts: Record<string, number>;
  onToggle: (value: string) => void;
  onClear: () => void;
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const words = find.trim().toLowerCase();
  const shown = group.options.filter((option) => picked.includes(option.value) || !words || option.label.toLowerCase().includes(words));
  const labels = group.options.filter((option) => picked.includes(option.value)).map((option) => option.label);
  const summary = !labels.length ? "Any" : labels.length <= 2 ? labels.join(", ") : `${labels.length} picked`;
  return (
    <FilterGroup title={group.title} wide={wide}>
      <PopoverPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setFind("");
        }}
      >
        <PopoverPrimitive.Trigger
          aria-label={`${group.title}: ${summary}`}
          className={cn(
            "flex h-touch w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-base shadow-xs",
            "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none data-[state=open]:border-ring",
            !labels.length && "text-muted-foreground",
          )}
        >
          <span className="min-w-0 truncate">{summary}</span>
          <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        </PopoverPrimitive.Trigger>
        {/* Not portalled: the Filters dialog only lets taps through to what's inside it. */}
        <PopoverPrimitive.Content
            data-filter-dropdown=""
            // The dialog keeps Escape from closing itself while this is open, so close it here.
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              setOpen(false);
              setFind("");
            }}
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className={cn(
              "z-[60] flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-56 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-xl",
              "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
            )}
          >
            {group.options.length >= FIND_FROM && (
              <div className="border-b p-1.5">
                <Input type="search" aria-label={`Find a ${group.title.toLowerCase()}`} placeholder={`Find a ${group.title.toLowerCase()}`} value={find} onChange={(event) => setFind(event.target.value)} />
              </div>
            )}
            <Scroller className="p-1.5" role="group" aria-label={group.title}>
              {shown.map((option) => {
                const on = picked.includes(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={on}
                    onClick={() => onToggle(option.value)}
                    className={cn("flex min-h-touch w-full items-center gap-3 rounded-lg px-3 text-left text-base hover:bg-hover", on && "font-semibold")}
                  >
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                      {on && <Check aria-hidden className="size-4" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">{counts[option.value] ?? 0}</span>
                  </button>
                );
              })}
              {!shown.length && <p className="px-3 py-2 text-sm text-muted-foreground">No {group.title.toLowerCase()} matches &ldquo;{find.trim()}&rdquo;</p>}
            </Scroller>
            {picked.length > 0 && (
              <div className="border-t p-1.5">
                <button type="button" onClick={onClear} className="flex min-h-touch w-full items-center justify-center rounded-lg text-sm font-semibold text-muted-foreground hover:bg-hover hover:text-foreground">
                  Clear {group.title.toLowerCase()}
                </button>
              </div>
            )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Root>
    </FilterGroup>
  );
}

// ---------------------------------------------------------------------
// Saved filters
// ---------------------------------------------------------------------

export interface SavedFilter {
  id: string;
  name: string;
  query: string;
}

/** This person's saved filters for a list, with save and delete. */
export function useSavedFilters(list: string) {
  const { data, reload } = useApi<SavedFilter[]>(`/companies/current/saved-filters?list=${list}`);
  const [saved, setSaved] = useState<SavedFilter[] | null>(null);
  useEffect(() => setSaved(data), [data]);
  return {
    saved: saved ?? [],
    reload,
    save: async (name: string, query: string) => setSaved(await api<SavedFilter[]>("/companies/current/saved-filters", { body: { list, name, query } })),
    remove: async (id: string) => setSaved(await api<SavedFilter[]>(`/companies/current/saved-filters/${id}`, { method: "DELETE" })),
  };
}

/** Saved filters as chips on the page, one tap to put them back on. The one on now is lit. */
export function SavedFilterChips({ saved, query, onApply }: { saved: SavedFilter[]; query: string; onApply: (query: string) => void }) {
  if (!saved.length) return null;
  return (
    <Scroller axis="x" className="flex gap-2" role="group" aria-label="Saved filters">
      {saved.map((entry) => {
        const on = entry.query === query;
        return (
          <button
            key={entry.id}
            type="button"
            aria-pressed={on}
            onClick={() => onApply(on ? "" : entry.query)}
            className={cn(
              "flex h-touch shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors",
              on ? "border-primary bg-primary/15 text-foreground" : "border-input text-muted-foreground hover:text-foreground",
            )}
          >
            <Bookmark aria-hidden className={cn("size-4", on && "fill-current text-primary")} />
            {entry.name}
          </button>
        );
      })}
    </Scroller>
  );
}
