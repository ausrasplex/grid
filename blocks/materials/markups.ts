// Which markup prices a material line (docs/materials-block.md §8, decided
// Dec 2026). Materials hold costs, never markups: a line's price is its cost
// plus the markup from the first place in the business's order that has one.
// Plain code with no imports, shared by the server and the browser, so the
// quote screen's live totals and the saved ones always agree.

/** Every place a markup can come from. */
export const MARKUP_SOURCES = ["LINE", "KIT", "QUOTE", "JOB", "CLIENT", "CATEGORY", "BUSINESS"] as const;
export type MarkupSource = (typeof MARKUP_SOURCES)[number];

/** Grid's starting order, most specific first. Line is always first. */
export const DEFAULT_MARKUP_ORDER: MarkupSource[] = [...MARKUP_SOURCES];

/** What each place is called on screen, and a line saying what it does. */
export const MARKUP_SOURCE_WORDS: Record<MarkupSource, { name: string; what: string }> = {
  LINE: { name: "Line", what: "Typed on one line of a quote or Kit" },
  KIT: { name: "Kit", what: "A Kit's markup for its materials" },
  QUOTE: { name: "Quote", what: "The quote's materials markup" },
  JOB: { name: "Job", what: "A job's markup, for every quote, variation and invoice on it" },
  CLIENT: { name: "Client", what: "A client's standing markup, for every job they give you" },
  CATEGORY: { name: "Category", what: "Your % for the material's category" },
  BUSINESS: { name: "Business", what: "Your one business markup" },
};

/**
 * The business's order made safe: Line first (always), every other place
 * once, unknown names dropped and missing ones added at the end in Grid's
 * order. So an old or broken saved order still prices every line.
 */
export function cleanMarkupOrder(order: unknown): MarkupSource[] {
  const known = new Set<string>(MARKUP_SOURCES);
  const picked: MarkupSource[] = ["LINE"];
  if (Array.isArray(order)) {
    for (const source of order) {
      if (typeof source === "string" && known.has(source) && !picked.includes(source as MarkupSource)) picked.push(source as MarkupSource);
    }
  }
  for (const source of DEFAULT_MARKUP_ORDER) if (!picked.includes(source)) picked.push(source);
  return picked;
}

/** Whether an order is Grid's own (so the screen can say "Grid's order"). */
export function isDefaultMarkupOrder(order: MarkupSource[]): boolean {
  return cleanMarkupOrder(order).every((source, index) => source === DEFAULT_MARKUP_ORDER[index]);
}

/** The % each place has for one line; missing or null means "none set here". */
export type MarkupCandidates = Partial<Record<MarkupSource, number | null | undefined>>;

export interface MarkupChoice {
  percent: number;
  from: MarkupSource;
}

/**
 * The markup that prices a line: the first place in the order that has a %.
 * Business is the fallback wherever it sits, because it's simply the next
 * one with a % when nothing above it has one. Null when nothing has a %.
 */
export function chooseMarkup(candidates: MarkupCandidates, order: MarkupSource[] = DEFAULT_MARKUP_ORDER): MarkupChoice | null {
  for (const source of cleanMarkupOrder(order)) {
    const percent = candidates[source];
    if (percent != null && Number.isFinite(percent)) return { percent, from: source };
  }
  return null;
}

/** A category's own %, else its parent's (categories are two deep), else none. */
export function categoryMarkup(categoryId: string | null | undefined, categories: { id: string; parentId: string | null; markupPct: number | null }[]): number | null {
  if (!categoryId) return null;
  const category = categories.find((entry) => entry.id === categoryId);
  if (!category) return null;
  if (category.markupPct != null) return category.markupPct;
  const parent = category.parentId ? categories.find((entry) => entry.id === category.parentId) : null;
  return parent?.markupPct ?? null;
}

/**
 * The markups a quote is priced with, other than its own and its lines':
 * kept on the quote so a draft doesn't change by itself when a setting
 * changes (it offers to update instead), and a sent quote never does.
 */
export interface MarkupContext {
  order: MarkupSource[];
  /** The job's markup, for this business. */
  job: number | null;
  /** The client's markup (their own, else their business's), and whose it is. */
  client: number | null;
  clientName: string | null;
  business: number | null;
  /** Each category's % with the parent already filled in, and its name, by category id. */
  categories: Record<string, { percent: number; name: string }>;
  /** Which client and job it was worked out for, so a change of either refreshes it. */
  forClientId: string | null;
  forProjectId: string | null;
}

/** A saved context read back safely (older quotes have none). */
export function readMarkupContext(value: unknown): MarkupContext | null {
  if (!value || typeof value !== "object") return null;
  const stored = value as Partial<MarkupContext>;
  const percentOrNull = (percent: unknown) => (typeof percent === "number" && Number.isFinite(percent) ? percent : null);
  const categories: MarkupContext["categories"] = {};
  if (stored.categories && typeof stored.categories === "object") {
    for (const [id, entry] of Object.entries(stored.categories)) {
      const percent = percentOrNull((entry as { percent?: unknown })?.percent);
      if (percent != null) categories[id] = { percent, name: String((entry as { name?: unknown }).name ?? "Category") };
    }
  }
  return {
    order: cleanMarkupOrder(stored.order),
    job: percentOrNull(stored.job),
    client: percentOrNull(stored.client),
    clientName: typeof stored.clientName === "string" ? stored.clientName : null,
    business: percentOrNull(stored.business),
    categories,
    forClientId: typeof stored.forClientId === "string" ? stored.forClientId : null,
    forProjectId: typeof stored.forProjectId === "string" ? stored.forProjectId : null,
  };
}

/** How a line says where its markup came from: "Job 15%", "Client: Hammond Builders 18%", "Cable 15%". */
export function markupLabel(choice: MarkupChoice, names: { clientName?: string | null; categoryName?: string | null } = {}): string {
  const percent = `${choice.percent}%`;
  switch (choice.from) {
    case "LINE":
      return `Custom markup ${percent}`;
    case "KIT":
      return `Kit markup ${percent}`;
    case "CLIENT":
      return names.clientName ? `Client: ${names.clientName} ${percent}` : `Client ${percent}`;
    case "CATEGORY":
      return `${names.categoryName ?? "Category"} ${percent}`;
    default:
      return `${MARKUP_SOURCE_WORDS[choice.from].name} ${percent}`;
  }
}
