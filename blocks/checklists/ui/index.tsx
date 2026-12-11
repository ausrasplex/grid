// Checklist pages and the panel it puts on job pages.
//   /checklists/job/<job>   the job's checklist: tick, add, change and reorder
//   panel "job.top"         the small Checklist card at the top of a job page

import { can, hasStandardsLibrary, notFound } from "@grid/core";
import { AddMoreChip, type BlockPages, type BlockPanels, CardLink, PageHeader } from "@grid/ui";
import { getProject, type JobAddMorePanelProps, type JobTopPanelProps } from "@grid/block-projects";
import { ArrowLeft, ListChecks } from "lucide-react";
import { listItems } from "../service";
import { Checklist } from "./Checklist";

export const pages: BlockPages = {
  job: async ({ ctx, params: [jobId] }) => {
    if (!jobId) throw notFound();
    const job = await getProject(ctx, jobId);
    const items = await listItems(ctx, job.id);
    return (
      <>
        <PageHeader
          title="Checklist"
          meta={
            <a href={`/jobs/${job.id}`} className="inline-flex items-center gap-1 hover:underline">
              <ArrowLeft className="size-3.5" /> {job.name}
            </a>
          }
        />
        <Checklist
          jobId={job.id}
          initial={items}
          canTick={can(ctx, "checklists.items.tick")}
          canManage={can(ctx, "checklists.items.manage")}
          archived={!!job.archivedAt}
          standardsOn={hasStandardsLibrary(ctx)}
          showTitle={false}
        />
      </>
    );
  },
};

export const panels: BlockPanels = {
  // An empty checklist: "+ Checklist" in the job page's Add more card.
  "job.addmore": async (props) => {
    const { ctx, job, area, singleArea } = props as typeof props & JobAddMorePanelProps;
    if (area && !singleArea) return null;
    if (job.status === "QUOTING" || job.status === "NOT_WON" || !can(ctx, "checklists.items.manage")) return null;
    return (await listItems(ctx, job.id)).length ? null : <AddMoreChip href={`/checklists/job/${job.id}`} label="Checklist" />;
  },

  // Top of the job page, above the work areas: the list is for the whole job.
  // A small card with how far along it is; the list itself is on its own page.
  "job.top": async (props) => {
    const { ctx, job } = props as typeof props & JobTopPanelProps;
    // A quote's job isn't work yet: no checklist until it's won.
    if (job.status === "QUOTING" || job.status === "NOT_WON") return null;
    const items = await listItems(ctx, job.id);
    // Nothing on it yet: no card (the Add more card has "+ Checklist").
    if (!items.length) return null;
    const done = items.filter((item) => item.doneAt).length;
    return (
      <section className="overflow-hidden rounded-xl bg-card" aria-label="Checklist">
        <CardLink
          href={`/checklists/job/${job.id}`}
          icon={<ListChecks className="size-5 text-primary" />}
          title="Checklist"
          description={`${done} of ${items.length} done`}
        />
      </section>
    );
  },
};
