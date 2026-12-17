import { notFound } from "next/navigation";
import { can } from "@grid/core";
import { Alert, Icon, LinkRow, List, PageHeader, Section, Stack, type BlockPages } from "@grid/ui";
import { ArrowLeft } from "lucide-react";
import { getSite } from "../service";
import { NewSiteForm } from "./NewSiteForm";
import { SitesList } from "./SitesList";
import { StructureEditor } from "./StructureEditor";
import { DeleteSite } from "./DeleteSite";
import { SiteDetails } from "./SiteDetails";
import { SiteNotes, type SiteNoteJson } from "./SiteNotes";
import { isPlainSite, pickable } from "../structure";

export const pages: BlockPages = {
  // /sites                    the Sites list
  // /sites/<id>[/...]        the site page: drawn by the projects block (next.config.ts sends it there)
  // /sites/<id>/structure     buildings and levels
  // /sites/<id>/notes[/<job>] the site's notes, opened from a Site notes card (back goes to that job, else the site)
  // /sites/<id>/settings      the site's name & address and Buildings & levels (like Job settings)
  "": async ({ ctx, params: [siteId, sub, jobId] }) => {
    if (!siteId) {
      return <SitesList solo={ctx.solo} canCreateJob={can(ctx, "projects.create")} canCreateSite={can(ctx, "sites.create")} scope={ctx.companyId ?? ""} />;
    }
    if (sub === "structure") {
      const site = await getSite(ctx, siteId);
      return <StructureEditor initial={site} canEdit={can(ctx, "sites.structure.edit")} canRemove={can(ctx, "sites.structure.remove")} />;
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
    if (sub === "settings") {
      const site = await getSite(ctx, siteId);
      // Only the business that owns the site changes it (a builder's shared site is theirs).
      if (!site.ownedByMe || !can(ctx, "sites.structure.edit")) return <Alert variant="error">You don't have permission to change this site.</Alert>;
      const plain = isPlainSite(site.buildings);
      const buildingCount = pickable(site.buildings).length;
      return (
        <>
          <PageHeader
            title="Site settings"
            meta={
              <a href={`/sites/${site.id}`} className="inline-flex items-center gap-1 hover:underline">
                <ArrowLeft className="size-3.5" /> {site.name}
              </a>
            }
          />
          <Stack>
            <SiteDetails site={{ id: site.id, name: site.name, address: site.address, addressParts: site.addressParts }} />
            <Section flush>
              <List>
                <LinkRow
                  href={`/sites/${site.id}/structure`}
                  icon={<Icon name="layers" />}
                  label="Buildings & levels"
                  description={plain ? "Add a granny flat, shed or second storey" : `${buildingCount} building${buildingCount === 1 ? "" : "s"}`}
                />
              </List>
            </Section>
            {can(ctx, "sites.delete") && <DeleteSite siteId={site.id} siteName={site.name} />}
          </Stack>
        </>
      );
    }
    notFound();
  },
  new: () => <NewSiteForm />,
};
