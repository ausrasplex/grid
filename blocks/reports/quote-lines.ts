// Report items as quote lines (docs/reports-block.md "Quote from a report").
// Pure, so it's tested on its own (test/quote-lines.test.ts).

export interface ItemForQuote {
  id: string;
  title: string;
  severityName: string | null;
}

/** "Loose wiring", or with the severity: "Loose wiring (Dangerous)". */
export function quoteLineText(item: Pick<ItemForQuote, "title" | "severityName">, withSeverity: boolean): string {
  const title = item.title.trim();
  return withSeverity && item.severityName?.trim() ? `${title} (${item.severityName.trim()})` : title;
}

/**
 * The lines for the picked items, in report order. Every line is fixed
 * unless the person ticked it as an optional extra.
 */
export function quoteLinesFor(items: ItemForQuote[], picked: { itemIds: string[]; optionalIds: string[]; withSeverity: boolean }) {
  const wanted = new Set(picked.itemIds);
  const optional = new Set(picked.optionalIds);
  return items.filter((item) => wanted.has(item.id)).map((item) => ({ itemId: item.id, description: quoteLineText(item, picked.withSeverity), optional: optional.has(item.id) }));
}
