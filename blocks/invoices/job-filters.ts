// Money on the Jobs table's Filters dialog (core `jobFilters` hook, Dec 2026):
// Ready to invoice, Unpaid, Overdue and Paid. Only for people who can see
// invoices. docs/stage-2-projects.md "The Jobs table".

import { can, requireCompany, type ListFilterGroup, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { isOverdue } from "./maths";

/** Approved invoices (the client has them, or Xero is about to). */
const APPROVED = ["WAITING", "SENT", "PART_PAID", "PAID"];

export async function jobFilters(ctx: RequestContext, projectIds: string[]): Promise<ListFilterGroup[]> {
  if (!can(ctx, "invoices.view") || !projectIds.length) return [];
  const companyId = requireCompany(ctx);
  const [invoices, finished] = await Promise.all([
    db.invoice.findMany({
      where: { companyId, deletedAt: null, projectId: { in: projectIds }, status: { not: "VOID" } },
      select: { projectId: true, status: true, dueDate: true },
    }),
    db.project.findMany({ where: { id: { in: projectIds }, status: "COMPLETED" }, select: { id: true } }),
  ]);
  const matches: Record<string, string[]> = {};
  const add = (projectId: string, value: string) => (matches[projectId] = [...new Set([...(matches[projectId] ?? []), value])]);
  const approvedJobs = new Set<string>();
  for (const invoice of invoices) {
    if (!invoice.projectId) continue;
    if (APPROVED.includes(invoice.status)) approvedJobs.add(invoice.projectId);
    // Waiting for Xero still counts as unpaid: the money hasn't come in.
    if (invoice.status === "SENT" || invoice.status === "PART_PAID" || invoice.status === "WAITING") add(invoice.projectId, "unpaid");
    if (isOverdue(invoice.dueDate, invoice.status)) add(invoice.projectId, "overdue");
  }
  // Paid in full: every approved invoice on the job is paid.
  for (const projectId of approvedJobs) if (!matches[projectId]?.includes("unpaid")) add(projectId, "paid");
  // Finished with nothing approved yet (none, or only a draft).
  for (const job of finished) if (!approvedJobs.has(job.id)) add(job.id, "toInvoice");
  return [
    {
      key: "money",
      title: "Money",
      order: 40,
      options: [
        { value: "toInvoice", label: "Ready to invoice" },
        { value: "unpaid", label: "Unpaid" },
        { value: "overdue", label: "Overdue" },
        { value: "paid", label: "Paid" },
      ],
      matches,
    },
  ];
}
