// Settings › Storage: Recently deleted, unfiled uploads, the clean-up
// history, and (server admin) space used and the clean-up settings.
import { redirect } from "next/navigation";
import { Alert, PageHeader, Stack, cn, groupLabel } from "@grid/ui";
import { getStorageSettings } from "@grid/db";
import { renderPanels } from "@/blocks";
import { getContext } from "@/lib/context";
import { History } from "@/components/storage/History";
import { ServerStorage } from "@/components/storage/ServerStorage";
import { UnfiledList } from "@/components/storage/UnfiledList";

export const metadata = { title: "Storage · Grid" };

export default async function StoragePage() {
  const ctx = await getContext();
  if (!ctx) redirect("/sign-in");
  const manager = !!ctx.companyId && ctx.permissions.has("companies.storage.manage");
  const admin = ctx.user.serverAdmin;
  if (!manager && !admin) return <Alert variant="error">Only Owners and Foremen can manage storage.</Alert>;

  const settings = await getStorageSettings();
  // Admins see deleted photos and documents with everything else in Recently deleted; others with storage access, here.
  const seesRecentlyDeleted = !!ctx.companyId && ctx.permissions.has("companies.deleted.manage");
  const deleted = manager && !seesRecentlyDeleted ? await renderPanels(ctx, "storage.deleted", {}) : [];
  return (
    <>
      <PageHeader title="Storage" subtitle="Deleted and unfiled photos, and what the clean-up has removed." />
      <Stack>
        {settings.mode !== "on" && (
          <Alert>
            {settings.mode === "off"
              ? "The automatic clean-up is switched off, so nothing is removed on its own."
              : "The clean-up is in dry-run mode: the history lists what would go, but nothing is removed."}
          </Alert>
        )}
        {seesRecentlyDeleted && (
          <Alert>
            Deleted photos, documents, jobs, quotes and everything else are in{" "}
            <a href="/settings/deleted" className="font-semibold underline">
              Settings › Recently deleted
            </a>
            .
          </Alert>
        )}
        {deleted}
        {manager && <UnfiledList days={settings.unfiledDays} />}
        <History serverAdmin={admin} />
        {admin && (
          <>
            <h2 className={cn("mt-4 px-1", groupLabel)}>Server (you're the server admin)</h2>
            <ServerStorage initial={settings} />
          </>
        )}
      </Stack>
    </>
  );
}
