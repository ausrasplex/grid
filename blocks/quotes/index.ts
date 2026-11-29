// Public API for blocks that depend on "quotes" (kits; invoices later).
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
