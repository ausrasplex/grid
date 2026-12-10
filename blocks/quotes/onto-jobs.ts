// Every quote is on a job (decided Dec 2026, docs/stage-2-projects.md "Job
// first, then quote"). Quotes made before that could have no job (it was
// made when the quote was accepted), or a hidden Quoting job (made for a
// take-off). When the server starts, this gives each of them an ordinary
// job. It only touches quotes with no job and Quoting jobs, so after the
// first start it does nothing.
//
//   Draft             → a New job
//   Sent              → a Quoted job
//   Accepted          → an Active job
//   Declined, withdrawn, expired or voided → a job closed as Not won
//   In Recently deleted → left alone
import "server-only";
import type { RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { openOldQuotingJob, setProjectStatus, type JobStage } from "@grid/block-projects";
import { makeJobFromQuote } from "./service";

const MOD = "quotes";

/** Acting as the person who started the quote, for the job's activity entries. */
function actingFor(userId: string, companyId: string): RequestContext {
  return { userId, companyId, permissions: new Set(), enabledBlocks: new Set(), solo: true };
}

const stageFor = (status: string): JobStage | null => (status === "DRAFT" ? "NEW" : status === "SENT" ? "QUOTED" : null);

export async function quotesOntoJobs(): Promise<{ made: number; opened: number; failed: number }> {
  let made = 0;
  let opened = 0;
  let failed = 0;

  // Old Quoting jobs: open them as ordinary jobs.
  const quotingJobs = await db.project.findMany({ where: { status: "QUOTING" }, select: { id: true, hostCompanyId: true } });
  for (const job of quotingJobs) {
    const quote = await db.quote.findFirst({ where: { projectId: job.id, companyId: job.hostCompanyId }, orderBy: { createdAt: "desc" }, select: { status: true, createdById: true } });
    try {
      if (await openOldQuotingJob({ companyId: job.hostCompanyId, projectId: job.id, stage: stageFor(quote?.status ?? "DRAFT") ?? "QUOTED", actorId: quote?.createdById ?? null })) opened++;
    } catch (error) {
      failed++;
      console.error(`[quotes] couldn't open the old Quoting job ${job.id}`, error);
    }
  }

  // Quotes with no job at all: make one.
  const loose = await db.quote.findMany({ where: { projectId: null, deletedAt: null }, orderBy: { createdAt: "asc" } });
  for (const quote of loose) {
    try {
      const ctx = actingFor(quote.createdById, quote.companyId);
      const projectId = await makeJobFromQuote(ctx, quote);
      const lost = ["DECLINED", "WITHDRAWN", "EXPIRED", "VOID"].includes(quote.status);
      await db.$transaction(async (tx) => {
        // Made New by createProject: Quoted or Active to match the quote (a lost one stays New, then closes as Not won below).
        if (!lost) await tx.project.update({ where: { id: projectId }, data: { stage: stageFor(quote.status) } });
        await tx.quote.update({ where: { id: quote.id }, data: { projectId } });
        await tx.quoteEvent.create({ data: { quoteId: quote.id, type: "JOB_CREATED", note: "Every quote is on a job now: one was made for it" } });
        await audit(tx, { blockId: MOD, actorId: quote.createdById, companyId: quote.companyId, projectId, entityType: "Quote", entityId: quote.id, action: "moved_onto_job", diff: { number: quote.number, status: quote.status } });
      });
      if (lost) await setProjectStatus(ctx, projectId, "NOT_WON");
      made++;
    } catch (error) {
      // No address and no site: it stays without a job until someone adds the address (Take-off and accepting still make one).
      failed++;
      console.error(`[quotes] couldn't make a job for ${quote.number}`, (error as Error).message);
    }
  }
  return { made, opened, failed };
}
