// Public API for blocks that depend on "quotes" (kits, invoices).
export {
  appendQuoteLines,
  getQuote,
  getTaxSettings,
  kitSettingsFor,
  listPriceItems,
  priceItemsByIds,
  quoteForJob,
  taxSettings,
  type NewQuoteLine,
  type PriceItemPrice,
  type QuoteView,
  type QuoteSnapshot,
} from "./service";
export { calculate, formatMoney, markupFor, sellFromMarkup, withKits } from "./money";
export { acceptedQuotesForJob, type AgreedLine, type AgreedQuote } from "./invoice-lines";
export { totalsFor } from "./snapshot";
// Materials on Kits (Materials part 5).
export { materialPricesByIds, materialKey, priceMaterialsFor } from "./markups";
// When the server starts: every quote onto a job (docs/stage-2-projects.md "Job first, then quote").
export { quotesOntoJobs } from "./onto-jobs";
