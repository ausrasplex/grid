// This week's earnings (docs/home-widgets.md, "This week's earnings"): the
// payments that came in this week, part payments included, by the day each
// was paid (Monday to Sunday in the server's timezone). Each payment is split
// into ex tax and tax in the same proportion as its invoice as approved (its
// snapshot), so later settings changes don't move it. Payments on voided or
// deleted invoices don't count.

import type { RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { addDays, localDay, weekStart, zonedMoment } from "@grid/block-scheduling";
import { splitPayment, type InvoiceSnapshot } from "./maths";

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
