# Grid

*One Grid. Built Block by Block.* A self-hosted construction jobsite app (Fieldwire-like) for Australian trades. Built solo-first (sole trader), then teams, then multi-company jobs with builders. Runs on the owner's Unraid server with Docker; a hosted site and federation come later.

The owner is a worker electrician, not a full-time developer. Explain changes in plain English, use Australian spelling and dates (en-AU), and keep trade wording real (job, site, level, sparky, test & tag).

## Words

- **Grid**: the app. **Block**: a feature package in `blocks/` (was "module"; never use that word). **Store**: where a business adds/removes Blocks (`/business/store`).
- **Core** (`required: true`, can't be switched off): sign-in and accounts, business/team/roles, **Clients**, **Sites & Jobs**, **Materials** (`docs/materials-block.md`), **Scheduling** (`docs/scheduling-block.md`), and the app frame (Home and its widgets, Settings, Store, centre button, Jump to search, notifications). Everything else is an optional Block.

## Naming (project rule)

Use plain, readable names everyone understands at a glance: `date`, not `d`; `quote`, not `q`; `event`, not `e`; `index`, not `i`; `settings`, not `s`. This applies to variables, parameters, callback arguments (`rows.map((row) => …)`), destructured names and small helper functions. The only short names kept are well-known conventions: `ctx` (RequestContext), `tx` (database transaction), `db`, `id`, `ip`, `api`, `cn` (class names helper), `z` (zod), React `ref`, generic type parameters (`T`), and `_`-prefixed values that are deliberately unused.

## Where the decisions are

Read the relevant doc before building. They are agreed designs, not suggestions.

| Doc | Covers |
|---|---|
| `docs/roadmap.md` | Phases and their order, Phase 1 details (done), expansion rules, Store/core decision |
| `docs/stage-2-projects.md` | Sites → Buildings → Levels, projects, Covers, contract chain, the job checklist. **Phase 2a is next.** |
| `docs/navigation.md` | Breadcrumbs, menus per screen size, centre button (§5a), Jump to search, route codes, one scanner |
| `docs/visual-style.md` | Concept C tokens and layout rules |
| `docs/ADDING_A_BLOCK.md` | How to add a Block, step by step |
| `docs/photos-block.md` | Photos & notes, file storage, the storage clean-up |
| `docs/backups.md` | Backups and restoring |
| `docs/unraid.md` | Installing on Unraid with the templates; every setting |
| `docs/materials-block.md` | Materials (core) and the Handover Block: job materials by trade and room, the landscape handover PDF |
| `docs/scheduling-block.md` | Visits on jobs, the Schedule, To be booked, warnings, time off (shared with Leave) |
| `docs/home-widgets.md` | Home's widgets: who sees what, the built-in Home, how a Block offers a widget, the `home` Block, what's still to build |
| `docs/analytics-block.md` | Analytics: metrics as Home widgets with Dates and Top: N, full views at /analytics/<metric>/<range>, what each counts, dates and financial years |
| `docs/kits-block.md` | Kits: saved bundles of quote lines, Add a Kit, one line or itemised on the PDF, custom labour rates, line/Kit/quote markups |
| `docs/worker-assets-block.md` | My Assets: a worker's own tools (tied to the person, not a business), parts, works with, lent to, service switch, price tracking, QR tags with the public "This belongs to…" page |
| `docs/business-email.md` | One server, many businesses: who each email is from (`{ companyId }` or `"server"`), "via Grid" fallback, `appUrl`/`publicUrl`, the `sending` Block (Settings › Business email), email tracking, web addresses (parts 3–4) |
| `docs/invoices-block.md` | Invoices (Grid is always the master record) and the Xero Block: Send with Grid / Xero / Grid with a copy in Xero, numbering, no silent fallback, payments read back |
| `docs/recently-deleted.md` | Deleting jobs (empty only), quotes, invoices (drafts and voided), clients, sites, assets and visits: Owners and Admins, only when nothing uses it, Settings › Recently deleted with Put back (Admins only), removed for good by the clean-up, numbers never reused; the Admin role |
| `docs/quotations-block.md`, `templates-block.md`, `documents-block.md`, `assets-block.md`, `inductions-credentials.md`, `deployment-modes.md` | Later Blocks |

If something isn't covered, ask rather than invent. When a decision is made, write it into the matching doc in the same change.

## Stack and commands

pnpm 10 monorepo · Node 22.18+ · Next.js 16 (App Router, Turbopack) · React 19 · TypeScript 5.9 · Prisma 7 (`prisma-client` generator, adapter-pg) · PostgreSQL · Better Auth 1.7 · Tailwind v4 + shadcn/ui · zod v4.

```bash
cp .env.example .env     # DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, APP_ENCRYPTION_KEY
pnpm install
pnpm db:migrate          # collects block schemas → migration → client
pnpm typecheck && pnpm test
pnpm dev
```

- Prisma needs `DATABASE_URL` set even to validate or generate.
- Each Block's `schema.prisma` is copied into `prisma/schema/block.<id>.prisma` by `pnpm db:collect`. Edit the Block's file, never the copy. Generated client: `packages/db/src/generated` (git-ignored).
- Before finishing a change: `pnpm typecheck`, `pnpm test`, and `pnpm build` must pass. For UI, look at it at phone (390px), tablet (834px) and desktop (1440px) widths.

## Layout

```
apps/web/      Next.js app: shell, sign-in, API dispatcher (/api/<block>/…), pages (/<address>/…, the Block id or its `address`, e.g. /jobs)
  src/blocks.ts        the list of Blocks in this build
  src/lib/auth.ts      Better Auth setup; lib/session.ts is the only place that asks who's signed in
  src/lib/context.ts   builds the RequestContext (user, company, permissions, Blocks, solo)
packages/core/ Block system: defineBlock, registry, permissions, menus, events, routing (tested)
packages/db/   Prisma client, audit(), secret encryption
packages/ui/   Shared components, icons, styles (concept C tokens)
blocks/        users, companies, themes, clients, materials, credentials, workerassets, sites, projects, signatures, templates, scheduling, sending, home (core); photos, quotes, kits, plans, markups, documents, signoffs, checklists, handover, assets, invoices, xero, analytics (optional)
prisma/        base, core and auth schemas; migrations
```

## Rules

- **Self-hosting is through Unraid Docker templates** (`unraid/grid.xml`, guide `docs/unraid.md`). Every environment variable Grid reads must be a field in that template and in `.env.example`, in the same change; `pnpm test` (`scripts/env.test.mjs`) fails otherwise. But only start-up and server set-up things are environment variables (database, addresses, secrets, folders). Settings an admin changes day to day live only in the app (`ServerSetting` or the company's settings), with defaults in code: never both. The email server is one of these (Settings › Email); passwords in settings are stored with `encryptSecret()`.

- **Everything is company-scoped.** Services take the RequestContext and only touch `ctx.companyId`. Never trust an id from the URL to pick the company. (The exceptions: a person's own tickets and licences, `credentials`, and their own tools, `workerassets`, are scoped to `ctx.userId`.)
- **Permissions are checked on the server** (route `permission`), as `"<block>.<thing>.<action>"`. Menus hiding things is only convenience. Each Block's `grants` set the built-in roles' defaults.
- **Blocks import only from Blocks they depend on**, via that Block's `index.ts`. Otherwise talk through events.
- **Every change writes the audit log** (`audit()` from `@grid/db`) inside the same transaction. It adds the request's IP and device itself; Settings › Activity shows it. Add new `entityType`s to `blocks/companies/activity-words.ts` if the camelCase split doesn't read well.
- **Solo-first, hide don't fork.** `ctx.solo` = one active member and no pending invites, worked out per request. Team-only menu items use `teamOnly: true`; `soloOnly` and `soloLabel` exist too. While solo, skip assign-to-person and approval steps; never build a separate "solo" version.
- **Store fields for later now** (visibility, listing, chain) even when the UI doesn't use them yet. Nothing gets size limits.
- **Menus:** `prominence: "primary"` (phone bar, rail, sidebar), `"main"` (desktop sidebar), or leave it out (under More).
- **Style (concept C):** dark graphite with hi-vis yellow, flat chrome, borderless cards. Use the theme tokens (`bg-card`, `text-muted-foreground`, `bg-primary`…), never raw colours. Plans and PDFs sit in `.paper` (light). No visible scrollbars below 1024px; use `Scroller` so edges fade when there's more. Touch targets ≥ 44px (`h-touch`).
- **Sign-in** is Better Auth only. Self-hosted is invite-only (`SIGNUP_MODE`); the first account is the server admin.

## Where things stand

- Done: stage 1a (Block system, users, companies, roles, Store, concept C shell), **Phase 1** (Better Auth, "Just me" setup, solo preset, team screens hidden while solo) and **Phase 2a** (sites and jobs, breadcrumbs, Sites list, earlier jobs and site notes, job numbers, route codes and /go links, Jump to search, Home "On site now"). What 2a decided is listed in `docs/stage-2-projects.md` under "What 2a built".
  **Phase 2b-lite** (photos Block: photos and notes per area, before/after, viewer, photo report, offline outbox, Take a photo centre button) is done too; see `docs/photos-block.md`. Core now has file storage (`StoredFile`, `/api/files`) and Block panels (`job.area`).
  **Phase 2c** (storage clean-up: pg-boss runner in `apps/web/src/lib/jobs.ts`, `lib/cleanup.ts`, Settings › Storage, Block `cleanup` hooks) is done too.
  **Phase 2d** (backups: `lib/backups.ts`, Settings › Backups, `scripts/grid-restore.sh`) is done too.
  **Phase 3a** (Quotes Block: tax settings, clients, price list, quick quote, PDF, send, accept → job; templates basics: Branding + PDF renderer) is done too; see "What 3a built" in `docs/quotations-block.md`.
  **Phase 3b** (customer signing: `signatures` core block, public pages/API at `/p/<block>` and `/api/public/<block>`, `/q/<token>`, `/verify`) is done too; see "What 3b built" in `docs/quotations-block.md`.
  **Phase 4a** (Plans block: PDF/image upload with a review of guessed sheet numbers and revisions, deep-zoom tiles rendered in the background, OpenSeadragon viewer, revisions) is done too; see `docs/plans-block.md`.
  **Phase 4b** (`markups` Block: pen, highlighter, text, shapes, arrows, clouds, Undo, length and area with a per-revision scale; photo pins in `photos`; the plan overlay in `@grid/ui` that Blocks draw on through the `plans.viewer` slot) is done too; see "What 4b built" in `docs/plans-block.md`.
  **Phase 5a** (`credentials` Block, core: **Wallet** (was My tickets & licences) at `/wallet`, photos, encrypted numbers, expiry badges, the Home card and 7 am reminder emails) is done too; see "Phase 5a" in `docs/roadmap.md`. Block jobs can have a `schedule`. (Home's `home.top` slot became widgets in Home widgets part 1.)
  **Phase 5b part 1** (`documents` Block: libraries, job documents and folders, versions, the PDF page viewer, pin to a job, Recently deleted; Office and CSV uploads in `/api/files`) is done too; see "What 5b part 1 built" in `docs/documents-block.md`.
  **Phase 5b part 2** (spreadsheet viewer: Excel, ODS and CSV read once by SheetJS into per-sheet JSON in the cache; tabs, frozen header row and first column, search, filter and sort, row cards, header row per version) is done too; see "What 5b part 2 built" in `docs/documents-block.md`.
  **Sharpness levels** (Settings › Plans & PDFs, server admin: Low/Medium/High/Extreme for plans, Low/Medium/High for documents and quote PDFs; a plan sheet can have its own level; Redraw existing) are done too; see "Sharpness" in `docs/plans-block.md`.
  **Phase 2e parts 1–2** (job Storage section, the Jobs table at /jobs, Archive and Restore job with copies drawn again for a day when opened) are done too; see "Job storage" in `docs/stage-2-projects.md`. A Block with files for jobs adds a `jobStorage` hook, and a `dropArchivedCopies` clean-up hook if it keeps big copies. **Delete job** (empty jobs only since Dec 2026, Owners, typed confirmation, Recently deleted first; see "Deleting a job") means a Block holding job data also adds a `purgeProject` clean-up hook, and an `inUse` hook so a job with its data in isn't deleted.
  **Plan PDFs and share links** (Download PDF in the plan viewer with chosen layers, built from the original upload; private `/s/<token>` links to chosen sheets for people without Grid) are done too; see "Plan PDFs" and "Sharing plans" in `docs/plans-block.md`. A Block that draws on plans adds a `planDrawing` hook so its drawing goes on them.
  **Phase 5b part 3** (the `signoffs` Block, a trial: sign off spreadsheet rows, progress, To do filter, match column so sign-offs follow rows into new versions, offline, Download with sign-offs; the viewer's `documents.sheet` slot in `@grid/ui` sheet-slot) is done too; see "What 5b part 3 built" in `docs/documents-block.md`.
  **Phase 5b part 4** (search inside documents: PDF text by pdftotext and spreadsheet cell text into PostgreSQL full-text search, Inside documents results opening at the page, find on page in the PDF viewer) is done too, which finishes Phase 5b; see "What 5b part 4 built" in `docs/documents-block.md`.
  **Phase 4c part 1** (trade icon library by trade with search, placing icons on plans as ICON markups, numbered versions per job, counts per sheet, level and job, trade layers) is done too; see "What part 1 built" under Phase 4c in `docs/roadmap.md`.
  **Phase 4c part 2** (the quote's Take-off section through the `quote.takeoff` slot, a price list item per icon number, Add to quote and "Take-off changed", Quoting jobs moved along by quote events) is done too; see "What part 2 built" under Phase 4c in `docs/roadmap.md`.
  **Phase 4c part 3** (custom icons built from a shape and letters in Settings › Icons, and manuals linked to an icon type at `/documents/icon/<key>`) is done too, which finishes Phase 4c.
  **Clients export and import** (Settings › Clients › Export & import: Excel/CSV export, import with a matching preview, Share our business card; contact cards only, never accounts) is done too; see "Export and import" in `docs/quotations-block.md`. `ClientBusiness.linkedCompanyId` and `Client.linkedUserId` wait for the contract chain.
  **Your own themes** (core `themes` Block: Settings › Themes, simple key colours plus every colour under Advanced, Grid or Soft look, readability warnings, export/import, business themes for Owners) is done too; see "Your own themes" in `docs/visual-style.md`.
  **Pictures** (business picture in Settings › Business details, made from the Branding logo until one is uploaded; the team shows it until each person adds their own; "Share my photo on business cards", Private by default; client logos and photos; zip export and import with a pictures folder) are done too; see "Pictures" under "Export and import" in `docs/quotations-block.md`. Square pictures live at `pictures/…` and are served by `/api/pictures/…`.
  **Contact files** (Share my contact on Profile, Share contact on a client's page: a vCard 3.0 .vcf to the phone's Share menu or downloaded; the import takes .vcf 2.1/3.0/4.0) are done too; see "Contact files" in `docs/quotations-block.md`.
  **Job checklist** (the `checklists` Block: a to-do list at the top of each job via the `job.top` slot; tick records who and when; "Tick checklist items" for anyone who can see the job, "Add and remove checklist items" for Owner/Foreman/Employee, so an Apprentice custom role ticks only) is done too; see "Job checklist" in `docs/stage-2-projects.md`.
  **Addresses in parts** (street, suburb, state, postcode everywhere an address is kept; the one line is always made from them; the address box shows the parts to check; older addresses split at start-up) are done too; see "Addresses" in `docs/stage-2-projects.md`.
  **Materials part 1** (the core `materials` Block: Settings › Materials with photos or colour swatches, brands, families and trades; the price list's material items now point at a material and brands moved there) is done too; see "What part 1 built" in `docs/materials-block.md`.
  **Materials part 2** (the `handover` Block: a job's list by trade and room at `/handover/<job>`, the landscape Fixtures & Finishes Schedule PDF, Settings › Handover, the client's `/h/<token>` link with Email to client) is done too; see "What part 2 built" in `docs/materials-block.md`.
  **Materials part 3** (Bring in on the handover list: plan icons per level and accepted quotes, through the core `jobMaterials` and `priceItemMaterials` Block hooks; changed-by-hand lines left alone) is done too; see "What part 3 built" in `docs/materials-block.md`.
  **Materials part 4** (costs, categories and supplier price lists: Materials keep costs only, never markups; categories two deep; Settings › Suppliers; import a wholesaler's CSV or Excel at `/materials/import` with columns mapped once per supplier, trade price else list, new lines added, a preview first; each material's suppliers' prices, Buy from and cost history; price list items' cost follows through `materials.costsChanged`; bulk change of brand and category for ticked or all matching materials, with Name starts with) is done too; see §6 in `docs/materials-block.md`. Markups moving off the price list is still to decide.
  **Phase 5c part 1** (the `assets` Block: assets, categories with their own fields, QR tags as route codes, sticker sheets for common label paper and Custom, the one scanner at `/scan` with the `scanLookup` hook) is done too; see "What part 1 built" in `docs/assets-block.md`.
  **Phase 5c part 2** (custody: Check out, Return, Take over, Move, movement history, With me) is done too; see "What part 2 built" in `docs/assets-block.md`.
  **Phase 5c part 3** (faults with Do not use and their steps, the Faults page, lost or stolen with Recovered and Retire as lost, emails to Owners and Foremen, Home's Needs attention) is done too; see "What part 3 built" in `docs/assets-block.md`.
  **Phase 5c part 4** (routines on categories and assets, test & tag, the log with pass or fail and tag colours, bookings, Overdue, the 6 am morning check) is done too; see "What part 4 built" in `docs/assets-block.md`. The asset screens follow Docket's Fixtures layout (decided Nov 2026). `@grid/ui` has a `DropdownMenu` (the ⋯ menus) and `SheetContent` takes a pinned `footer`.
  **Scheduling part 1** (the core `scheduling` Block at `/schedule`, always on: visits on jobs with one or more per job, tentative, done, cancel and "Mark job complete?"; the agenda and To be booked; warnings for clashes, a busy day and time off with Book anyway; Settings › Scheduling & time off; Home's Today card) is done too; see "What part 1 built" in `docs/scheduling-block.md`. Time off is core's `Leave` (companies), shared with the future Leave Block. There's no Scheduled job status: active jobs get a second status from visits ("Active • Scheduled", "To be booked") through the `jobSecondStatus` Block hook, shown on the job page, the Jobs table (with a filter) and every job list.
  **Lead source** (core `clients`: "How did they find you?" chips on the client form, Referral asks who referred them, the business's list at Settings › Clients › Lead sources with hide not delete, a job's own "How this job came in") is done too, the Analytics groundwork; see "Lead source" in `docs/quotations-block.md`.
  **Phase 5c part 5** (scans count as seen, Not seen after 30 days, "Do you still have it?" after 14 days with Yes/No on Home, test & tag reminder emails 14 days before, Assets on site on the job page, Settings › Asset categories › Reminders, the Grid look's Needs attention card) is done too; see "What part 5 built" in `docs/assets-block.md`. Formatting helpers a server page calls live in a file without "use client" (`blocks/assets/ui/format.ts`).
  **Phase 5c part 4b** (Docket's layout for Assets: cards by where the gear is with chips, category pictures, the ⋯ menu and summary line, warranty and value, brands with support details shared through Materials, kit pieces, manuals and documents shown inside Grid, Duplicate with shared manuals, the asset register PDF) is done too; see "What part 4b built" in `docs/assets-block.md`.
  **Document templates** (the editor at Settings › Document templates: drag-and-drop elements, live preview, placeholders, versions; quotes drawn from a template chosen per quote or client; starters Quick quote, Homeowner quote, Builder tender) and **T&C files** (Settings › Terms & conditions, each template's default, on the end of the quote's PDF or a separate file, per quote) are done too; see "What the editor build made" in `docs/templates-block.md` and "Terms & conditions files" in `docs/quotations-block.md`. Blocks register `documentTypes` to get templates.
  **Kits part 1** (the `kits` Block: Settings › Kits with how Kits show on PDFs and a margin target, Kits that add up or have a fixed price, Add a Kit on quotes through the `quote.add` slot, Kits on the quote screen and PDF with one line or itemised, custom labour rates, markups per line, Kit and quote) is done too; see "What part 1 built" in `docs/kits-block.md`. Quotes asks for Settings › Kits through the core `kitSettings` hook.
  **Home widgets part 1** (the core `home` Block: Home is each person's widgets per business, else the business default, else Grid's built-in Home; Blocks offer widgets with `homeWidgets` in the manifest and draw them from their ui `homeWidgets`; Overview, On site now, Today, Needs attention, Active jobs, Shortcuts and number widgets; `home.top` and `home.tiles` became widgets and `home.widgets` became `home.shortcuts`) and **Home widgets part 2** (edit mode: Edit Home, drag by the handle, ⋯ with Settings, Move, Size, Duplicate and Remove with Undo, + Add widget grouped by Block with locked widgets, a name and settings per widget, Reset to default; `PUT /api/home/layout`) and **Home widgets part 3** (Settings › Widgets for Owners and Admins: the business's default Home edited like Home, a switch per widget for everyone, business-wide widget settings; `home.widgets.manage`) and **Home widgets part 4** (the This week widget, Monday to Sunday with time away; This week's earnings: invoice payments that came in this week, part payments too, ex tax (Invoices Block, moved from accepted quotes Dec 2026), the weekly goal, last week and the tax, `invoices.earnings.view`) are done too; see `docs/home-widgets.md`. **Analytics part 1** (the `analytics` Block: Lead sources, New vs repeat clients, Top suburbs, Jobs finished, Visits per week and Busiest days as Home widgets with their own Dates and Top: N, full views at `/analytics/<metric>/<range>`, `analytics.view`) is done too; see `docs/analytics-block.md`.
  **Wallet links** (Wallet › Share at `/wallet/share`: private `/w/<token>` links to the tickets you pick, for 24 hours, 7 or 30 days or to a chosen day, Allow downloads per link, always the tickets as they are now with Expired marked, an optional PIN with 5 tries then a 15-minute lock, QR code, Copy and Share, Change, Turn off, Clear ended links, and a log of each opening) are done too; see "Wallet links" in `docs/roadmap.md`. Public routes can read a cookie (`PublicRequest.cookie`).
  **Invoices and Xero part 1** (the `invoices` Block: a draft when a job is finished, from its accepted quotes; New invoice on the job; Approve with Grid numbering, the kept PDF, email or "I'll send it myself"; payments, Void, Void and redo; Settings › Invoicing with Send with. The `xero` Block: Settings › Xero, Connect with OAuth and granular scopes, push on Approve for Send with Xero and the copy mode, Xero's email, void, webhooks with signature checks and the 30-minute `xero.sync`) is done too; see "What part 1 built" in `docs/invoices-block.md`. Public routes can read a header and the exact bytes (`PublicRequest.header`, `.raw`).
  **Worker Assets** (the core `workerassets` Block at `/my-assets`: a worker's own tools tied to the person, not a business; Docket's Fixtures layout with parts, works with, lent to, a Service switch for test & tag reminders, price tracking ported from Docket, manuals and documents, Duplicate; QR tags with Tag settings and the public "This belongs to…" page) is done too; see `docs/worker-assets-block.md`. A Block can give a route code a page for people signed out (`publicRouteTargets`). The sticker layouts and drawing now live in `templates`.
  **Business email part 1** (every email says who it's from, `app().mail.send(mail, { companyId } | "server")`; business email goes out "<Business> via Grid" with replies to the business; one `appUrl`/`publicUrl` in `@grid/db`) is done too; see "What part 1 built" in `docs/business-email.md`.
  **Business email part 2** (the core `sending` Block: Settings › Business email at `/sending`, the business's own email server, Save logs in to check, Send test, used only once it has worked, no quiet fallback; `smtpTransport()` is the one way to log in to an email server) is done too; see "What part 2 built" in `docs/business-email.md`.
  **Email tracking** (business emails to clients get an HTML version with an invisible picture and links through Grid: Opened and every link click with date, time and IP on the quote's and invoice's Emails card and in Settings › Activity with the client as who; a per-business privacy switch at Settings › Business email › Email tracking; clicks recorded from the browser, and likely link checkers like Outlook's Safe Links kept but greyed and not counted; Activity now has search) is done too; see "Email tracking" in `docs/business-email.md`. A Block asks for it with `track` on the mail.
  **Receipts** (a paid-in-full invoice emails the client a receipt PDF by itself, once, however it got paid, in Grid or from Xero, through `invoices.paid` → the `invoices.receipt` job; Send receipt / Send again and Download on the invoice; Settings › Invoicing › Receipts) are done too; see "3a. Receipts" in `docs/invoices-block.md`. **Invoice and Receipt templates** (document types `invoices.invoice` and `invoices.receipt` in Settings › Document templates, one default per business, the invoice's version frozen at Approve; starters Standard and Simple invoice, Standard and Short receipt) are done too; see "3b" there.
  **Recently deleted** (Owners and Admins delete jobs (empty only), quotes, invoices (drafts and voided), clients, sites, assets and visits, only when nothing uses them; **Settings › Recently deleted** with Put back for Admins only; removed for good by the clean-up after Recently deleted runs out; numbers never reused through `NumberFloor`) and the built-in **Admin** role (above Owner: everything, while Owners get all but `adminOnly` permissions like Put back; the person who sets up a business is its Admin and a business always keeps one) are done too; see `docs/recently-deleted.md`. A Block that keeps something pointing at a job, client, quote, site or asset adds an `inUse` hook; one whose things can be deleted adds `recentlyDeleted` and a `purgeDeleted` clean-up hook.
- Next: **Scheduling part 2** (week view with drag, the phone calendar feed), then **Phase 5c vehicles** (`docs/assets-block.md` §11, build order 6–10), then the public tag page (§10). OCR, product scanning and the product catalogue are later.
- Background work: a block declares `jobs` in its manifest (`"plans.render": { handler }`) and queues with `app().jobs.send(name, data)` (pg-boss, or inline when JOBS=off).
- Things Grid can rebuild go in `cacheRoot()` (`<files>/.cache`): backups and the stray-file sweep skip it.
- PDFs: `renderPdf(await toHtml(<Doc/>))` from `@grid/block-templates`. To show a PDF inside the app (never a new tab: it leaves the installed app), turn it into page pictures with `renderPdfPages()` from `@grid/db` (into `cacheRoot()`) and show them with `PageViewer` from `@grid/ui`. `toHtml` loads `react-dom/server` lazily (Next refuses a static import). Locally set `CHROMIUM_PATH` to a Chromium binary; the image sets it.
- Throw errors with `badRequest`/`forbidden`/`notFound`/`conflict` and check them with `isHttpError()`, never `instanceof` (Blocks can get their own copy of the core module).
- The screens say "job"; the code says "project". Keep it that way.
- The screens say "client", never "customer" (one shared Clients list for jobs and quotes, core `clients` Block).

- In `docs/templates-block.md`, a template is built from **elements**; "Block" always means a Grid feature package.
