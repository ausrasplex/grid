import { notFound } from "next/navigation";
import { can } from "@grid/core";
import { PageHeader, type BlockPages } from "@grid/ui";
import { ArrowLeft } from "lucide-react";
import { getSite } from "../service";
import { NewSiteForm } from "./NewSiteForm";
import { SitesList } from "./SitesList";
import { StructureEditor } from "./StructureEditor";
import { SiteNotes, type SiteNoteJson } from "./SiteNotes";

export const pages: BlockPages = {
  // /sites                    the Sites list
  // /sites/<id>[/...]        the site page: drawn by the projects block (next.config.ts sends it there)
  // /sites/<id>/structure     buildings and levels
  // /sites/<id>/notes[/<job>] the site's notes, opened from a job's Site notes card (back goes to that job)
  "": async ({ ctx, params: [siteId, sub, jobId] }) => {
    if (!siteId) {
      return <SitesList solo={ctx.solo} canCreateJob={can(ctx, "projects.create")} canCreateSite={can(ctx, "sites.create")} />;
    }
    if (sub === "structure") {
      const site = await getSite(ctx, siteId);
      return <StructureEditor initial={site} canEdit={can(ctx, "sites.structure.edit")} />;
    }
    if (sub === "notes") {
      const site = await getSite(ctx, siteId);
      return (
        <>
          <PageHeader
            title="Site notes"
            meta={
              <a href={jobId ? `/jobs/${encodeURIComponent(jobId)}` : `/sites/${site.id}`} className="inline-flex items-center gap-1 hover:underline">
                <ArrowLeft className="size-3.5" /> {jobId ? "Back to the job" : site.name}
              </a>
            }
          />
          <SiteNotes siteId={site.id} initial={JSON.parse(JSON.stringify(site.notes)) as SiteNoteJson[]} canEdit={can(ctx, "sites.notes.edit")} showTitle={false} />
        </>
      );
    }
    notFound();
  },
  new: () => <NewSiteForm />,
};
