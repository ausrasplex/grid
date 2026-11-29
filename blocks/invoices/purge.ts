// Deleting a job or a business (docs/roadmap.md "Deleting a business",
// docs/stage-2-projects.md "Deleting a job").
//
// Invoices are tax records, so deleting a job only removes its drafts: an
// approved invoice stays (on the Invoices list, without its job). Deleting
// the whole business removes everything.

import type { LevelUsage } from "@grid/core";
import { db } from "@grid/db";
import { dropCache } from "./pdf";

export async function companyUsage(companyId: string): Promise<LevelUsage[]> {
  const count = await db.invoice.count({ where: { companyId } });
  return [{ count, one: "invoice", many: "invoices" }];
}

export async function purgeCompany(companyId: string): Promise<void> {
  const invoices = await db.invoice.findMany({ where: { companyId }, select: { id: true } });
  await dropCache(invoices.map((invoice) => invoice.id));
  await db.$transaction(async (tx) => {
    await tx.invoice.deleteMany({ where: { companyId } });
    await tx.invoiceSettings.deleteMany({ where: { companyId } });
  });
}

/** A deleted job, for good: its drafts go; approved invoices stay, without the job. Their PDFs stay too. */
export async function purgeProject(projectId: string, companyId: string): Promise<string[]> {
  const drafts = await db.invoice.findMany({ where: { companyId, projectId, status: "DRAFT" }, select: { id: true } });
  await dropCache(drafts.map((invoice) => invoice.id));
  await db.$transaction(async (tx) => {
    await tx.invoice.deleteMany({ where: { companyId, projectId, status: "DRAFT" } });
    await tx.invoice.updateMany({ where: { companyId, projectId }, data: { projectId: null } });
  });
  return [];
}
