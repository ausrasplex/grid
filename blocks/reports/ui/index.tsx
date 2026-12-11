// Reports pages and the panels it puts on job pages (docs/reports-block.md).
//   /reports/settings        Settings › Reports: Titles, Severity tags, Standards books, the Checklist switch
//   /reports/job/<job>       a job's reports, and New report
//   /reports/<report>        one report: details, Standards, items
//   panel "job.area"         the Reports card on a job page (only once there's one)
//   panel "job.addmore"      "+ Report" in the job page's Add more card, while there's none

import { can, forbidden, notFound } from "@grid/core";
import { AddMoreChip, CardLink, PageHeader, type BlockPages, type BlockPanels } from "@grid/ui";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { feed, type PhotoItem } from "@grid/block-photos";
import { getProject, type JobAddMorePanelProps, type JobAreaPanelProps } from "@grid/block-projects";
import { listSeverities, listStandards, listTitles, reportSettings } from "../lists";
import { canQuote, quotesFromReport } from "../quoting";
import { getReport, hasStandardsLibrary, listReports, roomSuggestions, sectionTitleSuggestions } from "../service";
import { ReportEditor, type JobPhotoJson } from "./ReportEditor";
import { ReportSettings } from "./ReportSettings";
import { ReportsList } from "./ReportsList";
import { StatusChip } from "./shared";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

const backToJob = (job: { id: string; name: string }) => (
  <a href={`/jobs/${job.id}`} className="inline-flex items-center gap-1 hover:underline">
    <ArrowLeft className="size-3.5" /> {job.name}
  </a>
);

export const pages: BlockPages = {
  settings: async ({ ctx }) => {
    if (!can(ctx, "reports.settings")) throw forbidden("Only the Owner can change the report settings.");
    const [titles, severities, standards, settings] = await Promise.all([listTitles(ctx, true), listSeverities(ctx, true), listStandards(ctx, true), reportSettings(ctx.companyId!)]);
    return (
      <ReportSettings
        titles={titles}
        severities={severities}
        standards={standards}
        addToChecklist={settings.addToChecklist}
        checklistOn={ctx.enabledBlocks.has("checklists")}
        canManage={can(ctx, "reports.settings")}
      />
    );
  },

  job: async ({ ctx, params: [jobId] }) => {
    if (!jobId) throw notFound();
    if (!can(ctx, "reports.view")) throw forbidden("You don't have permission to see reports.");
    const job = await getProject(ctx, jobId);
    const reports = await listReports(ctx, job.id);
    return (
      <>
        <PageHeader title="Reports" meta={backToJob(job)} />
        <ReportsList jobId={job.id} initial={reports} canEdit={can(ctx, "reports.edit") && !job.archivedAt} />
      </>
    );
  },

  // /reports/<report>
  "": async ({ ctx, params: [reportId] }) => {
    if (!reportId) throw notFound();
    if (!can(ctx, "reports.view")) throw forbidden("You don't have permission to see reports.");
    const { report, job } = await getReport(ctx, reportId);
    const canEdit = can(ctx, "reports.edit") && report.status === "DRAFT" && !job.archivedAt;
    const [titles, severities, standards, rooms, photos, quotes, sectionTitles] = await Promise.all([
      listTitles(ctx),
      listSeverities(ctx),
      listStandards(ctx),
      canEdit ? roomSuggestions(ctx, job.id) : Promise.resolve([]),
      canEdit && can(ctx, "photos.view") ? feed(ctx, job.id).then((result) => result.items.filter((item): item is PhotoItem => item.kind === "photo")) : Promise.resolve([]),
      quotesFromReport(ctx, report.id),
      canEdit ? sectionTitleSuggestions(ctx) : Promise.resolve([]),
    ]);
    return (
      <>
        <PageHeader title={`${report.number} ${report.title}`} status={<StatusChip status={report.status} revision={report.revision} />} meta={<a href={`/reports/job/${job.id}`} className="inline-flex items-center gap-1 hover:underline"><ArrowLeft className="size-3.5" /> Reports · {job.name}</a>} />
        <ReportEditor
          initial={report}
          job={{ id: job.id, name: job.name }}
          areas={job.areas}
          titles={titles}
          severities={severities}
          standards={standards}
          rooms={rooms}
          photos={json<JobPhotoJson[]>(photos)}
          canEdit={canEdit}
          canSaveTitles={can(ctx, "reports.edit")}
          canDelete={can(ctx, "reports.delete")}
          canTakePhotos={can(ctx, "photos.add")}
          quotes={quotes}
          sectionTitles={sectionTitles}
          canQuote={canQuote(ctx)}
          hasLibrary={hasStandardsLibrary(ctx)}
        />
      </>
    );
  },
};

export const panels: BlockPanels = {
  // No reports yet: "+ Report" in the job page's Add more card.
  "job.addmore": async (props) => {
    const { ctx, job, area, singleArea } = props as typeof props & JobAddMorePanelProps;
    if (area && !singleArea) return null;
    if (job.status === "NOT_WON" || !can(ctx, "reports.edit")) return null;
    return (await listReports(ctx, job.id)).length ? null : <AddMoreChip href={`/reports/job/${job.id}`} label="Report" />;
  },

  // The Reports card: how many, and the newest. Reports are for the whole job, so only on the whole-job view.
  "job.area": async (props) => {
    const { ctx, job, area, singleArea } = props as typeof props & JobAreaPanelProps;
    if (area && !singleArea) return null;
    if (!can(ctx, "reports.view")) return null;
    const reports = await listReports(ctx, job.id);
    if (!reports.length) return null;
    const drafts = reports.filter((report) => report.status === "DRAFT").length;
    const description = [`${reports.length} report${reports.length === 1 ? "" : "s"}`, drafts ? `${drafts} draft${drafts === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
    return (
      <section className="overflow-hidden rounded-xl bg-card" aria-label="Reports">
        <CardLink href={`/reports/job/${job.id}`} icon={<ClipboardList className="size-5 text-primary" />} title="Reports" description={description} />
      </section>
    );
  },
};
