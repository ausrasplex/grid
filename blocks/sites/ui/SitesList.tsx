"use client";

// Sites list (docs/navigation.md §4): Active · Mine · Archived, search by
// site, address or customer, most recently opened first.

import { useEffect, useState } from "react";
import {
  ActionButton,
  Alert,
  Badge,
  EmptyState,
  Icon,
  List,
  Loading,
  PageHeader,
  RowIcon,
  SearchInput,
  Section,
  Segmented,
  Stack,
  useApi,
} from "@grid/ui";
import type { SiteListRow, SitesTab } from "../service";

type Row = Omit<SiteListRow, "archivedAt" | "lastOpenedAt"> & { archivedAt: string | null; lastOpenedAt: string | null };

const date = (value: string) => new Date(value).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

const TABS: readonly SitesTab[] = ["active", "mine", "archived"];

export function SitesList({ solo, canCreateJob, canCreateSite }: { solo: boolean; canCreateJob: boolean; canCreateSite: boolean }) {
  const [tab, setTab] = useState<SitesTab>("active");
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  /** The tab and search have been read from the address (so Back to /sites?tab=archived opens Archived). */
  const [ready, setReady] = useState(false);

  // Coming back (Back from a job or site): the tab and search are in the address, /sites?tab=archived&q=smith.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromAddress = params.get("tab") as SitesTab | null;
    if (fromAddress && TABS.includes(fromAddress) && !(solo && fromAddress === "mine")) setTab(fromAddress);
    const words = params.get("q") ?? "";
    setSearchText(words);
    setQuery(words.trim());
    setReady(true);
  }, [solo]);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchText.trim()), 200);
    return () => clearTimeout(timer);
  }, [searchText]);

  // Keep the address in step (replaced, not a new history entry), so Back comes back to this tab and search.
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    if (tab === "active") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [ready, tab, query]);

  // Wait until the address has been read, so Active doesn't load first and flash.
  const { data, error, loading } = useApi<Row[]>(ready ? `/sites?tab=${tab}${query ? `&q=${encodeURIComponent(query)}` : ""}` : null);

  const tabs: { value: SitesTab; label: string }[] = [
    { value: "active", label: "Active" },
    // "Mine" only means something once there's a team.
    ...(solo ? [] : [{ value: "mine" as const, label: "Mine" }]),
    { value: "archived", label: "Archived" },
  ];

  return (
    <>
      <PageHeader
        title="Sites"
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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Segmented label="Which sites" items={tabs} value={tab} onChange={setTab} />
          <SearchInput
            label="Search sites"
            placeholder="Address, client or site name"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            className="flex-1"
          />
        </div>
        {!ready || (loading && !data) ? (
          <Loading rows={4} />
        ) : error ? (
          <Alert variant="error">{error}</Alert>
        ) : !data?.length ? (
          <Section flush>
            <EmptyState title={query ? "No sites match that" : tab === "archived" ? "Nothing archived yet" : "No sites yet"}>
              {query
                ? "Try part of the street name or the client's surname."
                : tab === "archived"
                  ? "A site moves here by itself when its last job is finished."
                  : canCreateSite
                    ? "Start a job with an address and its site appears here, or add a site first with New site."
                    : "Start a job with an address and its site appears here."}
            </EmptyState>
          </Section>
        ) : (
          <Section flush>
            <List>
              {data.map((site) => (
                <li key={site.id}>
                  <a
                    href={`/sites/${site.id}`}
                    className="flex min-h-touch-lg items-center gap-3 px-4 py-3 transition-colors hover:bg-hover active:bg-hover sm:px-5"
                  >
                    <RowIcon>
                      <Icon name={site.kind === "MANAGED" ? "building" : "home"} />
                    </RowIcon>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-semibold">{site.name}</span>
                        {site.kind === "MANAGED" && <Badge>Managed</Badge>}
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
          </Section>
        )}
      </Stack>
    </>
  );
}
