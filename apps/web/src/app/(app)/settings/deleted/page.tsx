// Settings › Recently deleted (docs/recently-deleted.md): everything the
// business deleted that can still be put back, for Admins. Jobs, quotes,
// invoices, clients, sites, assets and visits come from each Block's
// `recentlyDeleted` hook (each checks its own Delete permission); deleted
// photos and documents are the Blocks' own `storage.deleted` panels. The
// nightly clean-up removes each thing for good once Recently deleted runs
// out (Storage settings, 30 days by default).
import { redirect } from "next/navigation";
import type { DeletedItem } from "@grid/core";
import { Alert, PageHeader, Stack } from "@grid/ui";
import { getStorageSettings } from "@grid/db";
import { registry, resolvePanels } from "@/blocks";
import { getContext } from "@/lib/context";
import { RecentlyDeletedList, type DeletedItemJson } from "@/components/deleted/RecentlyDeletedList";

export const metadata = { title: "Recently deleted · Grid" };

const DAY = 86_400_000;
/** The order the lists show in; anything else after these. */
const ORDER = ["Jobs", "Quotes", "Invoices", "Visits", "Clients", "Client businesses", "Sites", "Buildings & levels", "Assets"];

export default async function RecentlyDeletedPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/sign-in");
  if (!ctx.companyId || !ctx.permissions.has("companies.deleted.manage")) return <Alert variant="error">Only an Admin can see Recently deleted.</Alert>;

  const settings = await getStorageSettings();
  const items: DeletedItem[] = [];
  for (const block of registry.blocks) {
    if (!block.recentlyDeleted || !(block.required || ctx.enabledBlocks.has(block.id))) continue;
    items.push(...(await (await block.recentlyDeleted())(ctx)));
  }
  const groups = [...new Set(items.map((item) => item.group))].sort((first, second) => {
    const rank = (group: string) => (ORDER.includes(group) ? ORDER.indexOf(group) : ORDER.length);
    return rank(first) - rank(second);
  });
  // Photos and documents: their own lists, left out when there's nothing in them.
  const panels = await resolvePanels(ctx, "storage.deleted", {});
  const toJson = (item: DeletedItem): DeletedItemJson => ({
    ...item,
    deletedAt: item.deletedAt.toISOString(),
    goneForGoodAfter: new Date(item.deletedAt.getTime() + settings.deletedDays * DAY).toISOString(),
  });

  return (
    <>
      <PageHeader title="Recently deleted" subtitle={`Hidden from everyone else. Put anything back within ${settings.deletedDays} days; after that it's removed for good.`} />
      <Stack>
        {settings.mode !== "on" && (
          <Alert>
            {settings.mode === "off"
              ? "The automatic clean-up is switched off, so nothing here is removed for good until it's switched on again (Settings › Storage, server admin)."
              : "The clean-up is in dry-run mode, so nothing here is removed for good yet (Settings › Storage, server admin)."}
          </Alert>
        )}
        {!groups.length && !panels.length && <Alert>Nothing has been deleted lately.</Alert>}
        {groups.map((group) => (
          <RecentlyDeletedList key={group} group={group} initial={items.filter((item) => item.group === group).map(toJson)} />
        ))}
        {panels.map((panel) => (
          <div key={panel.blockId}>{panel.node}</div>
        ))}
      </Stack>
    </>
  );
}
