// The Sites list page's data (Dec 2026, docs/navigation.md §4): every site
// matching the search (all tabs, so the page counts each one) with its filter
// groups: Suburb, Has site notes and Set out from here, and other Blocks'
// through the core `siteFilters` hook (Client and Last job from Jobs).

import { app, mergeFilterGroups, optionsFromNames, requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { listSites, type SiteListRow } from "./service";

export interface SitesPage {
  rows: SiteListRow[];
  filters: ListFilterGroup[];
}

export async function sitesPage(ctx: RequestContext, options: { q?: string }): Promise<SitesPage> {
  requireCompany(ctx);
  const rows = await listSites(ctx, { tab: "all", q: options.q });
  if (!rows.length) return { rows, filters: [] };
  const siteIds = rows.map((row) => row.id);

  const [notes, buildings] = await Promise.all([
    // A site's notes are shown to everyone who can see the site.
    db.siteNote.groupBy({ by: ["siteId"], where: { siteId: { in: siteIds }, deletedAt: null }, _count: { _all: true } }),
    db.building.findMany({ where: { siteId: { in: siteIds }, deletedAt: null, archivedAt: null }, select: { siteId: true, _count: { select: { levels: { where: { deletedAt: null, archivedAt: null } } } } } }),
  ]);
  const withNotes = new Set(notes.map((row) => row.siteId));
  // Set out: more than one building, or levels added to one.
  const buildingCount = new Map<string, number>();
  const withLevels = new Set<string>();
  for (const building of buildings) {
    buildingCount.set(building.siteId, (buildingCount.get(building.siteId) ?? 0) + 1);
    if (building._count.levels > 0) withLevels.add(building.siteId);
  }
  const setOut = (siteId: string) => (buildingCount.get(siteId) ?? 0) > 1 || withLevels.has(siteId);

  const groups: ListFilterGroup[] = [
    {
      key: "suburb",
      title: "Suburb",
      order: 20,
      options: optionsFromNames(rows.map((row) => row.addressParts.suburb)),
      matches: Object.fromEntries(rows.filter((row) => row.addressParts.suburb.trim()).map((row) => [row.id, [row.addressParts.suburb.trim()]])),
    },
    {
      key: "notes",
      title: "Site notes",
      order: 50,
      options: [
        { value: "yes", label: "Has site notes" },
        { value: "no", label: "No notes" },
      ],
      matches: Object.fromEntries(rows.map((row) => [row.id, [withNotes.has(row.id) ? "yes" : "no"]])),
    },
    {
      key: "setOut",
      title: "Buildings & levels",
      order: 60,
      options: [
        { value: "yes", label: "Set out" },
        { value: "no", label: "Not set out" },
      ],
      matches: Object.fromEntries(rows.map((row) => [row.id, [setOut(row.id) ? "yes" : "no"]])),
    },
  ];

  for (const block of app().registry.blocks) {
    if (!block.siteFilters || !(block.required || ctx.enabledBlocks.has(block.id))) continue;
    try {
      groups.push(...(await (await block.siteFilters())(ctx, siteIds)));
    } catch (error) {
      console.error(`[sites] ${block.id} couldn't give site filters`, error);
    }
  }
  return { rows, filters: mergeFilterGroups(groups) };
}
