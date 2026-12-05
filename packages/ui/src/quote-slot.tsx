"use client";

// The quote editor's take-off slot (phase 4c, docs/quotations-block.md
// "Take-off from plans"): lets the Markups Block show a quote's Take-off
// section (icon counts from the job's plans) and turn counts into lines,
// without Quotes knowing about plans. Markups adds a panel to the
// "quote.takeoff" slot (props: QuoteTakeoffPanelProps) and uses
// useQuoteTakeoff() inside it.

import { createContext, useContext, type ReactNode } from "react";

/** What the quote page passes to every "quote.takeoff" panel (plus ctx). */
export interface QuoteTakeoffPanelProps {
  quote: { id: string; number: string; title: string; projectId: string | null };
}

/**
 * One line a take-off wants on the quote: a count of an icon and number,
 * priced from what the number links to: a Material (cost plus markup), or a
 * Labour & set prices item (Materials part 5 step 4).
 */
export interface TakeoffLine {
  /** "<icon key>#<number>": how the quote recognises the line later. */
  takeoffKey: string;
  qty: number;
  materialId?: string | null;
  priceItemId?: string | null;
}

/** What an icon number links to, as the quote's pickers give it. */
export interface TakeoffLink {
  materialId?: string | null;
  priceItemId?: string | null;
  name: string;
}

export interface QuoteTakeoffValue {
  /** The quote can be changed (a draft) by this person. */
  editable: boolean;
  /** The job the take-off counts from (null until a take-off is started). */
  projectId: string | null;
  /** Take-off lines on the quote now: takeoffKey → qty. */
  onQuote: Record<string, number>;
  /** Makes the Quoting job if there's none, and returns the job to open the plans of. */
  start: () => Promise<string>;
  /** Adds each line (or updates the quantity of the one already there), priced from its item. */
  addLines: (lines: TakeoffLine[]) => Promise<void>;
  /** The quote's Materials picker (with Labour & set prices a tap away); resolves with what was picked, or null if closed. */
  chooseItem: () => Promise<TakeoffLink | null>;
  /** Names of materials and Labour & set prices items, by id, for showing what each number is linked to. */
  itemNames: (ids: string[]) => Promise<Record<string, string>>;
}

const QuoteTakeoffContext = createContext<QuoteTakeoffValue | null>(null);

export function QuoteTakeoffProvider({ value, children }: { value: QuoteTakeoffValue; children: ReactNode }) {
  return <QuoteTakeoffContext.Provider value={value}>{children}</QuoteTakeoffContext.Provider>;
}

/** The quote this take-off panel sits in. */
export function useQuoteTakeoff(): QuoteTakeoffValue {
  const value = useContext(QuoteTakeoffContext);
  if (!value) throw new Error("useQuoteTakeoff() must be used inside the quote editor");
  return value;
}

// ---------------------------------------------------------------------
// The quote editor's "Add" slot (docs/kits-block.md): other Blocks add
// choices to the quote's Add sheet (beside "From the price list" and
// "Type a line"), like Kits' "Add a Kit". A Block puts a panel in the
// "quote.add" slot (props: QuoteTakeoffPanelProps); inside it,
// useQuoteAdd() registers its choice and opens its own sheet when tapped.
// Lines it adds go in on the server, then the quote reloads.
// ---------------------------------------------------------------------

/** One choice in the quote's Add sheet. */
export interface QuoteAddChoice {
  id: string;
  label: string;
  description: string;
  icon?: ReactNode;
  /** Tapped: the Add sheet closes, then this runs. */
  open: () => void;
}

export interface QuoteAddValue {
  quoteId: string;
  /** The quote can be changed (a draft) by this person. */
  editable: boolean;
  pricesIncludeTax: boolean;
  /** Sections already on the quote, for putting new lines in one. */
  sections: string[];
  /** Saves what's on screen, so lines added on the server go after it. */
  save: () => Promise<void>;
  /** Loads the quote again after lines were added on the server. */
  reload: () => Promise<void>;
  /** Adds a choice to the Add sheet; returns a function that takes it away. */
  register: (choice: QuoteAddChoice) => () => void;
}

const QuoteAddContext = createContext<QuoteAddValue | null>(null);

export function QuoteAddProvider({ value, children }: { value: QuoteAddValue; children: ReactNode }) {
  return <QuoteAddContext.Provider value={value}>{children}</QuoteAddContext.Provider>;
}

/** The quote this Add panel sits in. */
export function useQuoteAdd(): QuoteAddValue {
  const value = useContext(QuoteAddContext);
  if (!value) throw new Error("useQuoteAdd() must be used inside the quote editor");
  return value;
}
