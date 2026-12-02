// This week's earnings (docs/home-widgets.md, "This week's earnings"): what
// the accepted quotes of jobs finished this week add up to, ex tax, with
// the tax on them. A job counts once, in the week it was marked finished
// (`completedAt`); a reopened job stops counting until it's finished again.
// Weeks run Monday to Sunday in the server's timezone. A rough guide from
// quotes, not accounting: invoices and payments are the record of money.

import type { RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { addDays, localDay, weekStart, zonedMoment } from "@grid/block-scheduling";
import { taxSettings } from "./service";
import { splitTaxIncluded } from "./money";
import { totalsFor, type QuoteSnapshot } from "./snapshot";

export interface WeekEarnings {
  /** Monday and Sunday of the week ("2026-11-30", "2026-12-06"). */
  firstDay: string;
  lastDay: string;
  exTaxCents: number;
  taxCents: number;
  /** Finished jobs this week. */
  finishedJobCount: number;
  /** Finished this week with no accepted quote (they count as $0). */
  finishedWithoutQuote: { id: string; name: string }[];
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
  const [settings, thisWeek, previousWeek] = await Promise.all([
    taxSettings(companyId),
    weekEarnings(companyId, monday),
    weekEarnings(companyId, addDays(monday, -7)),
  ]);
  return { thisWeek, previousWeek, taxName: settings.taxName, currency: settings.currency, locale: settings.locale };
}

async function weekEarnings(companyId: string, firstDay: string): Promise<WeekEarnings> {
  const lastDay = addDays(firstDay, 6);
  const jobs = await db.project.findMany({
    where: {
      // The business's own jobs, and jobs it's on in someone else's contract chain.
      OR: [{ hostCompanyId: companyId }, { companies: { some: { companyId } } }],
      deletedAt: null,
      status: "COMPLETED",
      completedAt: { gte: zonedMoment(firstDay), lt: zonedMoment(addDays(firstDay, 7)) },
    },
    select: { id: true, name: true },
    orderBy: { completedAt: "asc" },
  });
  const empty = { firstDay, lastDay, exTaxCents: 0, taxCents: 0, finishedJobCount: jobs.length, finishedWithoutQuote: [] as { id: string; name: string }[] };
  if (!jobs.length) return empty;

  // Accepted only: voided, declined and withdrawn quotes never count.
  const quotes = await db.quote.findMany({
    where: { companyId, deletedAt: null, status: "ACCEPTED", projectId: { in: jobs.map((job) => job.id) } },
    select: { projectId: true, currentRevisionId: true, acceptedOptions: true, uploadedTotal: true },
  });
  const revisions = new Map(
    (
      await db.quoteRevision.findMany({
        where: { id: { in: quotes.map((quote) => quote.currentRevisionId).filter((id): id is string => !!id) } },
        select: { id: true, snapshot: true },
      })
    ).map((revision) => [revision.id, revision.snapshot as unknown as QuoteSnapshot]),
  );
  const settings = await taxSettings(companyId);
  const defaultRate = (settings.codes.find((code) => code.id === settings.defaultTaxCodeId) ?? settings.codes.find((code) => code.active))?.rate ?? 0;

  let exTaxCents = 0;
  let taxCents = 0;
  for (const quote of quotes) {
    const snapshot = quote.currentRevisionId ? revisions.get(quote.currentRevisionId) : undefined;
    if (snapshot) {
      // The sent revision, with the optional extras the client chose (as on the invoice).
      const chosen = Array.isArray(quote.acceptedOptions) ? (quote.acceptedOptions as number[]) : [];
      const totals = totalsFor(snapshot, chosen);
      exTaxCents += totals.subtotalExCents;
      taxCents += totals.taxCents;
    } else if (quote.uploadedTotal != null) {
      const split = splitTaxIncluded(Math.round(Number(quote.uploadedTotal) * 100), defaultRate);
      exTaxCents += split.exTaxCents;
      taxCents += split.taxCents;
    }
  }
  const quoted = new Set(quotes.map((quote) => quote.projectId));
  return { ...empty, exTaxCents, taxCents, finishedWithoutQuote: jobs.filter((job) => !quoted.has(job.id)) };
}
