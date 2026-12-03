// Plans pages and the panel on job pages.
//   /plans/job/<projectId>            the job's sheets, upload
//   /plans/sheet/<sheetId>[/<versionId>]  the viewer (current revision unless one is given)
//   slot "plans.viewer"                 other Blocks draw on the sheet (markups, photo pins)
//   panel "job.area"                    "Plans · 24 sheets", and the sheets for the level you're on

import { AddMoreChip, CardLink, rowLines } from "@grid/ui";
import { FileStack } from "lucide-react";
import { can, isHttpError } from "@grid/core";
import type { BlockPages, BlockPanels, PlanViewerPanelProps, PublicPages } from "@grid/ui";
import { getProject, type JobAddMorePanelProps, type JobAreaPanelProps } from "@grid/block-projects";
import { sheetLayers } from "../layers";
import { getSheet, listSheets, sheetsForArea } from "../service";
import { PlansList, type SheetRowJson } from "./PlansList";
import { SharedPlans, type SharedPlansJson } from "./SharedPlans";
import { Viewer, type SheetJson } from "./Viewer";

const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  job: async ({ ctx, params: [projectId] }) => {
    const job = await getProject(ctx, projectId ?? "");
    const rows = await listSheets(ctx, job.id);
    return <PlansList projectId={job.id} jobName={job.name} initial={json<SheetRowJson[]>(rows)} canUpload={can(ctx, "plans.upload")} canShare={can(ctx, "plans.share")} />;
  },
  sheet: async ({ ctx, params: [sheetId, versionId], panels }) => {
    const sheet = await getSheet(ctx, sheetId ?? "");
    const job = await getProject(ctx, sheet.projectId);
    const areas = job.areas.map((area) => ({
      buildingId: area.buildingId,
      levelId: area.levelId,
      label: area.levelId ? (job.site.buildings.length > 1 ? `${area.buildingName} · ${area.levelName}` : area.levelName!) : area.buildingName,
    }));
    // Markups, photo pins… drawn over the sheet by other Blocks.
    const overlayProps: PlanViewerPanelProps = {
      sheet: { id: sheet.id, projectId: sheet.projectId, number: sheet.number, buildingId: sheet.buildingId, levelId: sheet.levelId },
      jobName: job.name,
    };
    const overlays = await panels("plans.viewer", { ...overlayProps });
    return (
      <Viewer
        overlays={overlays}
        sheet={json<SheetJson>(sheet)}
        versionId={versionId && sheet.versions.some((version) => version.id === versionId) ? versionId : null}
        jobName={job.name}
        areas={areas}
        permissions={{ manage: can(ctx, "plans.manage"), upload: can(ctx, "plans.upload"), layers: can(ctx, "plans.layers") }}
        layers={await sheetLayers(ctx, sheet.id)}
      />
    );
  },
};

/** A shared plan link, /s/<token> (docs/plans-block.md "Sharing plans"). */
export const publicPages: PublicPages = {
  s: async ({ params: [token] }) => {
    const { openSharedPlans } = await import("../share");
    try {
      return <SharedPlans view={json<SharedPlansJson>(await openSharedPlans(token ?? ""))} />;
    } catch (error) {
      if (!isHttpError(error) || error.status !== 404) throw error;
      return (
        <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-2 px-4 py-10">
          <h1 className="text-xl font-bold">This link isn&apos;t working</h1>
          <p className="text-muted-foreground">It may have been turned off or run out, or the job has finished. Ask whoever sent it for a new link.</p>
        </main>
      );
    }
  },
};

export const panels: BlockPanels = {
  // No sheets on the job yet: "+ Plans" in the Add more card.
  "job.addmore": async (props) => {
    const { ctx, job, area } = props as typeof props & JobAddMorePanelProps;
    if (!can(ctx, "plans.view") || !can(ctx, "plans.upload")) return null;
    const { total } = await sheetsForArea(ctx, job.id, area);
    return total ? null : <AddMoreChip href={`/plans/job/${job.id}`} label="Plans" />;
  },

  "job.area": async (props) => {
    const { ctx, job, area } = props as typeof props & JobAreaPanelProps;
    if (!can(ctx, "plans.view")) return null;
    const { total, here, recent } = await sheetsForArea(ctx, job.id, area);
    // No sheets yet: no card (the Add more card has "+ Plans").
    if (!total) return null;
    const list = here.length ? here : recent;
    return (
      <section className="overflow-hidden rounded-xl bg-card" aria-label="Plans">
        <CardLink href={`/plans/job/${job.id}`} icon={<FileStack className="size-5 text-primary" />} title="Plans" description={`${total} sheet${total === 1 ? "" : "s"}`} />
        {list.length > 0 && (
          <ul className={rowLines}>
            {list.slice(0, 5).map((item) => (
              <li key={item.id}>
                <a href={`/plans/sheet/${item.id}`} className="flex min-h-touch items-center gap-3 px-4 py-2 hover:bg-hover">
                  <span className="w-20 shrink-0 truncate font-semibold">{item.number}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{item.title || item.disciplineName}</span>
                  {item.current?.revision && <span className="shrink-0 text-xs text-muted-foreground">Rev {item.current.revision}</span>}
                </a>
              </li>
            ))}
          </ul>
        )}
        {here.length > 0 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Sheets for this level</p>}
      </section>
    );
  },
};
