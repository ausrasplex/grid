// Where Standards are used on reports (the core standardsUsedOn hook,
// docs/standards-block.md "Used on"): drafts and sent reports referencing
// one of these clauses (the report's own Standards or an item's), on jobs
// still active that this business can see. Each report once.

import type { RequestContext, StandardUse } from "@grid/core";
import { db } from "@grid/db";
import { activeVisibleJobs } from "@grid/block-projects";
import { getReport, reportNumber } from "./service";

export async function standardsUsedOn(ctx: RequestContext, sourceBlockId: string, references: string[]): Promise<StandardUse[]> {
  if (!ctx.companyId || !references.length || !ctx.permissions.has("reports.view")) return [];
  const refs = await db.reportStandardRef.findMany({
    where: { sourceBlockId, sourceReference: { in: references }, report: { companyId: ctx.companyId, deletedAt: null } },
    select: { report: { select: { id: true, number: true, title: true, status: true, revision: true, projectId: true } }, item: { select: { title: true } } },
  });
  const jobs = await activeVisibleJobs(ctx, refs.map((ref) => ref.report.projectId));
  const byReport = new Map<string, typeof refs>();
  for (const ref of refs) if (jobs.has(ref.report.projectId)) byReport.set(ref.report.id, [...(byReport.get(ref.report.id) ?? []), ref]);
  // A title with {placeholders} shows filled, as on the report's list.
  const titles = new Map<string, string>();
  for (const [reportId, list] of byReport) {
    const title = list[0]!.report.title;
    if (!title.includes("{")) continue;
    const [{ reportTextFacts }, { fillReportText, reportTextValues }] = await Promise.all([import("./pdf"), import("./text-placeholders")]);
    const { report, job } = await getReport(ctx, reportId);
    const { facts } = await reportTextFacts(ctx, report, job);
    titles.set(reportId, fillReportText(title, reportTextValues(facts)));
  }
  return [...byReport.values()].map((list) => {
    const report = list[0]!.report;
    const job = jobs.get(report.projectId)!;
    const items = [...new Set(list.flatMap((ref) => (ref.item ? [ref.item.title] : [])))];
    return {
      group: "Reports",
      title: `${reportNumber(report.number)} ${titles.get(report.id) ?? report.title}`.trim(),
      meta: [[job.jobNumber, job.name].filter(Boolean).join(" "), items.length ? `Item: ${items[0]}${items.length > 1 ? ` and ${items.length - 1} more` : ""}` : null].filter(Boolean).join(" · "),
      href: `/reports/${report.id}`,
      badge: report.status === "ISSUED" ? "Sent" : "Draft",
    };
  });
}
