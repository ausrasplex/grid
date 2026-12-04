// This week's earnings (docs/home-widgets.md, "This week's earnings"): the
// payments that came in this week, part payments included, by the day each
// was paid (Monday to Sunday in the server's timezone). Each payment is split
// into ex tax and tax in the same proportion as its invoice as approved (its
// snapshot), so later settings changes don't move it. Payments on voided or
// deleted invoices don't count.

import type { RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { addDays, localDay, weekStart, zonedMoment } from "@grid/block-scheduling";
import { acceptedQuotesForJob } from "@grid/block-quotes";
import { invoiceTotals, splitPayment, type InvoiceSnapshot } from "./maths";

export interface WeekEarnings {
  /** Monday and Sunday of the week ("2026-11-30", "2026-12-06"). */
  firstDay: string;
  lastDay: string;
  exTaxCents: number;
  taxCents: number;
  /** Payments that came in this week, and how many invoices they were on. */
  paymentCount: number;
  invoiceCount: number;
}

export interface EarningsSummary {
  thisWeek: WeekEarnings;
  previousWeek: WeekEarnings;
  /** For "GST this week". */
  taxName: string;
  currency: string;
  locale: string;
}

/** This week's and last week's earnings for the business. */
export async function earningsSummary(ctx: RequestContext, now = new Date()): Promise<EarningsSummary> {
  const companyId = ctx.companyId!;
  const monday = weekStart(localDay(now));
  const [thisWeek, previousWeek, latest] = await Promise.all([
    weekEarnings(companyId, monday),
    weekEarnings(companyId, addDays(monday, -7)),
    db.invoice.findFirst({ where: { companyId, snapshot: { not: undefined } }, orderBy: { approvedAt: "desc" }, select: { snapshot: true } }),
  ]);
  // Words and currency as on the business's invoices (Australian GST until it has one).
  const tax = (latest?.snapshot as unknown as InvoiceSnapshot | null)?.tax;
  return { thisWeek, previousWeek, taxName: tax?.taxName ?? "GST", currency: tax?.currency ?? "AUD", locale: tax?.locale ?? "en-AU" };
}

async function weekEarnings(companyId: string, firstDay: string): Promise<WeekEarnings> {
  const lastDay = addDays(firstDay, 6);
  const payments = await db.invoicePayment.findMany({
    where: {
      companyId,
      paidOn: { gte: zonedMoment(firstDay), lt: zonedMoment(addDays(firstDay, 7)) },
      invoice: { voidedAt: null, deletedAt: null, status: { not: "VOID" } },
    },
    select: { amount: true, invoiceId: true, invoice: { select: { snapshot: true } } },
  });
  let exTaxCents = 0;
  let taxCents = 0;
  for (const payment of payments) {
    const totals = (payment.invoice.snapshot as unknown as InvoiceSnapshot | null)?.totals;
    const split = splitPayment(Math.round(Number(payment.amount) * 100), totals);
    exTaxCents += split.exTaxCents;
    taxCents += split.taxCents;
  }
  return { firstDay, lastDay, exTaxCents, taxCents, paymentCount: payments.length, invoiceCount: new Set(payments.map((payment) => payment.invoiceId)).size };
}

// ---------------------------------------------------------------------------
// The estimate (docs/home-widgets.md, "Expected this week"): what this week's
// jobs could add if each is paid this week. Only an estimate: a job counts
// when it has a confirmed visit this week (tentative and cancelled ones
// don't), even if it has more visits later, in case it's finished this week.
// Earlier weeks' unpaid invoices aren't counted.
// ---------------------------------------------------------------------------

export interface ExpectedJob {
  projectId: string;
  name: string;
  /** Ex tax: what's still owing on its invoices, else its accepted quotes. */
  exTaxCents: number;
  /** Where the amount came from; "none" has no invoice or accepted quote yet. */
  from: "invoice" | "quote" | "none";
}

export interface ExpectedEarnings {
  /** All of this week's jobs together, ex tax. */
  exTaxCents: number;
  jobs: ExpectedJob[];
  /** Jobs with no invoice and no accepted quote: they add nothing. */
  unpriced: number;
}

export async function expectedEarnings(ctx: RequestContext, now = new Date()): Promise<ExpectedEarnings> {
  const companyId = ctx.companyId!;
  const monday = weekStart(localDay(now));
  const visits = await db.visit.findMany({
    where: {
      companyId,
      deletedAt: null,
      isTentative: false,
      status: { not: "CANCELLED" },
      startsAt: { gte: zonedMoment(monday), lt: zonedMoment(addDays(monday, 7)) },
    },
    select: { projectId: true },
  });
  const projectIds = [...new Set(visits.map((visit) => visit.projectId))];
  if (!projectIds.length) return { exTaxCents: 0, jobs: [], unpriced: 0 };

  const [projects, invoices] = await Promise.all([
    db.project.findMany({ where: { hostCompanyId: companyId, id: { in: projectIds }, deletedAt: null, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.invoice.findMany({
      where: { companyId, projectId: { in: projectIds }, deletedAt: null, voidedAt: null, status: { not: "VOID" } },
      select: { projectId: true, status: true, snapshot: true, totalCents: true, paidCents: true, pricesIncludeTax: true, lines: { select: { qty: true, unitPrice: true, taxLabel: true, taxRate: true } } },
    }),
  ]);

  const jobs: ExpectedJob[] = [];
  for (const project of projects) {
    const own = invoices.filter((invoice) => invoice.projectId === project.id);
    if (own.length) {
      // What's still owing, ex tax: approved ones in the proportion they were approved with, drafts from their lines.
      let exTaxCents = 0;
      for (const invoice of own) {
        if (invoice.status === "DRAFT") {
          exTaxCents += invoiceTotals(invoice.lines.map((line) => ({ qty: Number(line.qty), unitCents: Math.round(Number(line.unitPrice) * 100), taxLabel: line.taxLabel, taxRate: Number(line.taxRate) })), invoice.pricesIncludeTax).subtotalExCents;
        } else {
          const owing = Math.max(0, invoice.totalCents - invoice.paidCents);
          exTaxCents += splitPayment(owing, (invoice.snapshot as unknown as InvoiceSnapshot | null)?.totals).exTaxCents;
        }
      }
      jobs.push({ projectId: project.id, name: project.name, exTaxCents, from: "invoice" });
      continue;
    }
    const quotes = await acceptedQuotesForJob(companyId, project.id);
    if (!quotes.length) {
      jobs.push({ projectId: project.id, name: project.name, exTaxCents: 0, from: "none" });
      continue;
    }
    const exTaxCents = quotes.reduce((sum, quote) => sum + invoiceTotals(quote.lines, quote.pricesIncludeTax).subtotalExCents, 0);
    jobs.push({ projectId: project.id, name: project.name, exTaxCents, from: "quote" });
  }
  return {
    exTaxCents: jobs.reduce((sum, job) => sum + job.exTaxCents, 0),
    jobs: jobs.sort((first, second) => second.exTaxCents - first.exTaxCents),
    unpriced: jobs.filter((job) => job.from === "none").length,
  };
}
