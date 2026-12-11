// Reports pages and the panels it puts on job pages (docs/reports-block.md).
//   /reports/settings        Settings › Reports: Titles, Severity tags, Standards books, the Checklist switch
//   /reports/job/<job>       a job's reports, and New report
//   /reports/<report>        one report: details, Sections, Standards, items, Send
//   /reports/<report>/pdf    its PDF inside Grid (…/pdf/rev/A for a sent version)
//   /reports/job/<job>/new   the job's reports with New report open (the job card's +)
//   panel "job.money"        the Reports card on a job page, laid out like the Quote card

import { can, forbidden, notFound } from "@grid/core";
import { app } from "@grid/core";
import { type BlockPages, type BlockPanels } from "@grid/ui";
import { feed, type PhotoItem } from "@grid/block-photos";
import { emailTrail } from "@grid/block-sending";
import type { TrackedEmailJson } from "@grid/block-sending/trail";
import { getProject, type JobMoneyPanelProps } from "@grid/block-projects";
import { listSeverities, listStandards, listTitles, reportSettings } from "../lists";
import { canQuote, quotesFromReport } from "../quoting";
import { getReport, hasStandardsLibrary, libraryLinks, listReports, roomSuggestions, sectionTitleSuggestions } from "../service";
import { reportTextFacts } from "../pdf";
import { licenceChoices, reportClientEmail, templateChoices } from "../sending";
import { JobReports } from "./JobReports";
import { ReportEditor, type JobPhotoJson } from "./ReportEditor";
import { ReportPdf } from "./ReportPdf";
import { ReportSettings } from "./ReportSettings";
import { ReportsList } from "./ReportsList";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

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
        standardsOn={hasStandardsLibrary(ctx)}
        canManage={can(ctx, "reports.settings")}
      />
    );
  },

  job: async ({ ctx, params: [jobId, sub] }) => {
    if (!jobId) throw notFound();
    if (!can(ctx, "reports.view")) throw forbidden("You don't have permission to see reports.");
    const job = await getProject(ctx, jobId);
    const reports = await listReports(ctx, job.id);
    const canEdit = can(ctx, "reports.edit") && !job.archivedAt;
    // The job card's + comes to /reports/job/<job>/new: New report opens straight away.
    return <ReportsList job={{ id: job.id, name: job.name }} initial={reports} canEdit={canEdit} startNew={canEdit && sub === "new"} />;
  },

  // /reports/<report>
  "": async ({ ctx, params: [reportId, sub, ...rest] }) => {
    if (!reportId) throw notFound();
    if (!can(ctx, "reports.view")) throw forbidden("You don't have permission to see reports.");
    // /reports/<report>/pdf, or …/pdf/rev/<letter> for a sent version.
    if (sub === "pdf") return <ReportPdf reportId={reportId} revision={rest[0] === "rev" ? (rest[1] ?? null) : null} />;
    if (sub) throw notFound();
    const { report, job } = await getReport(ctx, reportId);
    const canEdit = can(ctx, "reports.edit") && report.status === "DRAFT" && !job.archivedAt;
    const [titles, severities, standards, rooms, photos, quotes, sectionTitles, emails, client, licences, templates, emailReady, textFacts, links] = await Promise.all([
      listTitles(ctx),
      listSeverities(ctx),
      listStandards(ctx),
      canEdit ? roomSuggestions(ctx, job.id) : Promise.resolve([]),
      canEdit && can(ctx, "photos.view") ? feed(ctx, job.id).then((result) => result.items.filter((item): item is PhotoItem => item.kind === "photo")) : Promise.resolve([]),
      quotesFromReport(ctx, report.id),
      canEdit ? sectionTitleSuggestions(ctx) : Promise.resolve([]),
      emailTrail(ctx.companyId!, "reports", report.id),
      reportClientEmail(ctx, job.id, job.clientId),
      // Only the person who prepared it can put their licence on it (the Wallet is theirs).
      canEdit && report.preparedById === ctx.userId ? licenceChoices(ctx) : Promise.resolve(null),
      canEdit ? templateChoices(ctx) : Promise.resolve([]),
      app().mail.configured({ companyId: ctx.companyId! }),
      reportTextFacts(ctx, report, job).then((result) => result.facts),
      // Standards Block references open on its clause page.
      libraryLinks(ctx, [...report.standards, ...report.items.flatMap((item) => item.standards)]),
    ]);
    return (
      <>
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
          canSend={can(ctx, "reports.issue") && !job.archivedAt}
          canReopen={can(ctx, "reports.edit") && !job.archivedAt}
          emailReady={emailReady}
          clientEmail={client.email ?? ""}
          emails={json<TrackedEmailJson[]>(emails)}
          licences={licences}
          templates={templates}
          canQuote={canQuote(ctx)}
          hasLibrary={hasStandardsLibrary(ctx)}
          textFacts={textFacts}
          libraryLinks={links}
        />
      </>
    );
  },
};

export const panels: BlockPanels = {
  // The Reports card, laid out like the Quote card: + for a new report, the job's reports underneath.
  "job.money": async (props) => {
    const { ctx, job } = props as typeof props & JobMoneyPanelProps;
    if (!can(ctx, "reports.view")) return null;
    const reports = await listReports(ctx, job.id);
    const canCreate = can(ctx, "reports.edit") && !job.archived;
    // Nothing yet and nobody here can add one: say nothing.
    if (!reports.length && !canCreate) return null;
    return <JobReports jobId={job.id} reports={reports} canCreate={canCreate} />;
  },
};
