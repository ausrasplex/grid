// Numbers are never given out twice (docs/recently-deleted.md "Numbers").
// Quote, job, asset and report numbers are worked out as "one more than the highest
// there is", so once a deleted one is removed for good its number would come
// back. The clean-up raises the floor first; the number makers start above it.

import type { Tx } from "./client";

export type NumberSeries = "quote" | "job" | "asset" | "report";

/** The highest number ever used in this series that's no longer in the database (0 when none). */
export async function numberFloor(tx: Tx, companyId: string, series: NumberSeries): Promise<number> {
  const row = await tx.numberFloor.findUnique({ where: { companyId_series: { companyId, series } } });
  return row?.highest ?? 0;
}

/** The number at the end of "Q-1042" or "J-1003", or null when there isn't one. */
export function trailingNumber(text: string | null | undefined): number | null {
  const numberPart = Number(text?.match(/(\d+)\s*$/)?.[1]);
  return Number.isFinite(numberPart) && numberPart > 0 ? numberPart : null;
}

/** Remember a number that's about to be removed for good, so it's never used again. */
export async function raiseNumberFloor(tx: Tx, companyId: string, series: NumberSeries, value: number | null): Promise<void> {
  if (!value) return;
  const current = await numberFloor(tx, companyId, series);
  if (value <= current) return;
  await tx.numberFloor.upsert({
    where: { companyId_series: { companyId, series } },
    create: { companyId, series, highest: value },
    update: { highest: value },
  });
}
