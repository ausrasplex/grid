# Kits Block: agreed design

Status: **Part 1 built** (Nov 2026): Kits in Settings › Kits, Add a Kit on quotes, Kits on the quote screen and PDF, custom labour rates, markups per line, per Kit and per quote, margin warnings. **Part 2 to come:** rough estimates (see "Still to come").

A **Kit** is a saved bundle of quote lines for a job done over and over: "Replace downlight", "New double power point", "Smoke alarm swap". Add one to a quote, say how many, and every line goes in priced from the price list that day. This is the "Assemblies (kits)" idea from `quotations-block.md` §2, built as its own optional Block (id `kits`, depends on `quotes`), so a business that never uses Kits can switch it off in the Store. It's on for sole traders by default (`SOLO_BLOCKS`).

## Decisions

- **Name: Kits.** ("Templates" is the document templates Block.) The code says Kit too.
- **Prices are locked once added.** A Kit's lines are copied onto the quote (`QuoteLine`'s kit columns) with that day's prices. Changing or removing the Kit, or the price list, never changes a quote. On the quote the lines can be changed like any others without touching the saved Kit.
- **How Kits show on the PDF** is the Owner's choice in **Settings › Kits**:
  - **Choose per Kit** (default): each Kit says *One line* or *Itemised*, and it can be changed when adding it and on each quote.
  - **Always one line:** every Kit is one line, e.g. "Replace downlight × 6 — $726.00", whatever the Kit or quote says.
  - A one-line Kit always has **its description under it**. Its unit price is the Kit's total ÷ how many.
- **Pricing:** a Kit **adds up** from its lines by default, or has a **fixed price** for one. A fixed price is shared over the lines in proportion to what they'd add up to (so itemised lines still add up to it, to the cent give or take rounding a unit price), and no markup changes it. Cost and margin still show.
- **Labour rates are price list labour items** (Standard, After hours, Apprentice…), as they already were; no separate Settings page. Any labour line, in a Kit or on a quote, uses a named rate or a **custom rate** (a typed $/hr, shown as "Custom rate"). When adding a Kit, and on a Kit on the quote, the labour rate can be changed for every labour line at once.
- **Markup, most specific wins: line → Kit → quote → price list.** (Dec 2026: now the business's markup order, with job, client, category and business markups after the quote's; see `materials-block.md` §8.)
  - A material line can have its own markup % (in the Kit, or on the quote).
  - A Kit can have a markup % for all its materials.
  - The quote's materials markup (already built) prices the rest.
  - Without any, a material is its price list price.
  - A line's or Kit's markup prices the line even when the quote's markup is off. On the quote, Kit markups show as "Kit markup 40%", line ones as "Custom markup 30%". When the quote's markup is on and some lines have their own, a note offers **Use this % for all** (clears them).
  - Fixed-price Kit lines are never marked up.
  - Markups, costs and margins only reach people with `quotes.costs.view`; others' saves keep them as they were.
- **Margin target** (Settings › Kits, optional): Kits under it show **Margin low** on the list and in the editor; a quote under it shows "Margin low: under your 35% target" in its totals.
- **Optional lines** in a Kit (a ceiling patch) are ticked off when adding it and aren't in its price on the list.
- **Whole units:** a material sold whole (a 100 m roll) rounds up after multiplying: 0.05 roll × 4 = 1 roll.
- **Removed price list items:** a Kit using one shows **Needs fixing** and can't be added to a quote until it's swapped, so it never quietly prices at $0.
- **Picking a material line (Dec 2026):** from Materials (Materials part 5 step 2, `materials-block.md` §8): the Materials picker with Favourites on top. Priced at cost plus the line's or Kit's markup, else the business's category or business markup; on a quote, the job's and client's markups apply too.
- **Start from a quote:** a new Kit can take ticked lines from any quote (price list lines stay linked to their item; anything else becomes an Other line). This is the "Save as Kit" idea, from the Kit's side.
- **Duplicate** makes "(copy)" to change into a variant, e.g. "Replace downlight — high ceiling".

## What part 1 built

- **`kits` Block** (`blocks/kits`): `Kit`, `KitLine`, `KitSettings`. Permissions `kits.view` (see Kits and add them to quotes they can write; Foreman) and `kits.manage` (make and change Kits and Settings › Kits; Owner). Menu: Settings › Kits (`/kits`).
- **Pages:** `/kits` (settings card for the Owner, search, category filter, most used first), `/kits/new`, `/kits/<id>` (name, description, category, lines with Material / Labour / Other, price for one with cost and margin, Adds up / Fixed price, Kit markup, On the quote PDF; Duplicate, Remove).
- **The maths** is `blocks/kits/pricing.ts` (`priceKit`, `lineQty`, `spread`, `marginLow`), unit-tested, used by the server and the editor's live price.
- **API** `/api/kits`: `GET/POST /`, `GET/PUT/DELETE /:id`, `POST /:id/duplicate`, `GET/PUT /settings`, `POST /:id/add` (quote, how many, optional lines, labour rate, section, display; needs `quotes.create` too).
- **Quotes changes:**
  - `QuoteLine` gained `markupPct`, `markupFrom` (LINE | KIT), `customRate`, and the Kit columns `kitGroup` (shared by one Add Kit's lines), `kitId`, `kitName`, `kitDetail`, `kitQty`, `kitDisplay`, `kitFixed`. Migration `20261129120000_kits`.
  - `money.ts`: `markupFor()` (line → quote), `LineInput.markupPct` and `fixedPrice`, and `withKits()` (a Kit's lines kept together where its first line is).
  - `snapshot.ts`: snapshot lines carry `kit` (name, description, how many, display as Settings › Kits says at sending), and `displayRows()` turns a one-line Kit into one row for the PDF, the built-in layout and the client's page. Indexes stay the snapshot's, so chosen extras and the handover's Bring in still match. Optional extras are never folded into a Kit's row.
  - `appendQuoteLines()` adds lines server-side (so a Foreman without costs still gets costs and markups stored); written to the activity log as `kit_added`.
  - The quote screen shows each Kit as a heading row (name × how many, total, one line or itemised) over its lines. Tapping it opens the **Kit sheet**: how many (every line scales; whole materials stay whole), labour rate, Kit markup, one line or itemised, description, section, **Unpack** (plain lines) and **Remove Kit**. A Kit line's section is set on the Kit.
  - The line sheet has **Labour rate** (named or custom) for labour lines and **Markup % for this line** for materials.
- **Core:** the `kitSettings` Block hook (`KitSettingsInfo`), so Quotes knows Settings › Kits without importing Kits. **`@grid/ui`:** the quote editor's `quote.add` slot (`QuoteAddProvider`, `useQuoteAdd()`): a Block registers a choice in the Add sheet and opens its own sheet.

## Still to come

- **Estimates** (part 2, decided Nov 2026): a rough, non-binding price for **any size of job**, from "about $700 for six downlights" to a ballpark for a whole house. The name **Estimate** is kept: the old "Estimate mode for larger jobs" was dropped (`quotations-block.md` "One quote screen for every job").
  - Built on the same quote screen (lines, Kits, price list, take-offs, markups). Its PDF says **"Estimate: not a fixed price"**, with an optional ± range (default in Settings › Kits).
  - Statuses *Draft*, *Sent*, *Turned into Quote*; no acceptance or signature. **Turn into Quote** copies every line, keeping the Estimate's prices (default) or updating to today's.
  - It sits on a job like a quote: one with no job yet starts a Quoting job. **A job whose only quotes are Estimates shows as "Estimating"** (a label on the Quoting status, not a new job status); it shows "Quoting" once a Quote is on it, then Won as now. One job keeps the whole story: Estimate → Quote → Won.
  - A part the Owner can switch off for businesses that only ever quote.
- Kits in take-offs: a markup icon linked to a Kit (`quotations-block.md` §2 "Markup icons link to assemblies").
- Kit choices (pick the downlight model when adding), Kits inside Kits, starter Kit packs per trade from the Store, a Kit's labour hours suggesting a visit length, and for teams a default rate per worker and who may use custom rates and markups.
- Analytics: most-used Kits and Kit revenue (`timesUsed` and `lastUsedAt` are kept now).
