// This week's earnings (docs/home-widgets.md, "This week's earnings"): what
// invoices paid in full this week add up to, ex tax, with the tax on them.
// An invoice counts once, in the week of the payment that paid it off (its
// last payment); part-paid invoices wait until they're paid in full, and
// voided or deleted ones never count. Amounts come from the invoice as
// approved (its snapshot), so later settings changes don't move them.
// Weeks run Monday to Sunday in the server's timezone.

import type { RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { addDays, localDay, weekStart, zonedMoment } from "@grid/block-scheduling";
import { isoDay, type InvoiceSnapshot } from "./maths";

export interface WeekEarnings {
  /** Monday and Sunday of the week ("2026-11-30", "2026-12-06"). */
  firstDay: string;
  lastDay: string;
  exTaxCents: number;
  taxCents: number;
  /** Invoices paid off this week. */
  paidInvoiceCount: number;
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
  // Invoices with a payment this week that are now paid in full…
  const paidThisWeek = await db.invoicePayment.findMany({
    where: { companyId, paidOn: { gte: zonedMoment(firstDay), lt: zonedMoment(addDays(firstDay, 7)) } },
    select: { invoiceId: true },
    distinct: ["invoiceId"],
  });
  const invoices = await db.invoice.findMany({
    where: { companyId, id: { in: paidThisWeek.map((payment) => payment.invoiceId) }, status: "PAID", voidedAt: null, deletedAt: null },
    select: { totalCents: true, snapshot: true, payments: { select: { paidOn: true }, orderBy: { paidOn: "desc" }, take: 1 } },
  });
  let exTaxCents = 0;
  let taxCents = 0;
  let paidInvoiceCount = 0;
  for (const invoice of invoices) {
    // …whose last payment (the one that paid it off) is in this week.
    const lastPayment = invoice.payments[0];
    if (!lastPayment) continue;
    const paidOffDay = isoDay(lastPayment.paidOn);
    if (paidOffDay < firstDay || paidOffDay > lastDay) continue;
    const totals = (invoice.snapshot as unknown as InvoiceSnapshot | null)?.totals;
    exTaxCents += totals ? totals.subtotalExCents : invoice.totalCents;
    taxCents += totals ? totals.taxCents : 0;
    paidInvoiceCount++;
  }
  return { firstDay, lastDay, exTaxCents, taxCents, paidInvoiceCount };
}
