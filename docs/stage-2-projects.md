# Stage 2 — Sites & Projects: agreed design

Status: **2a built** (November 2026); 2b agreed, not built. Built in two parts: **2a** (jobs on sites, for sole traders) first, **2b** (multi-company) later. See `roadmap.md`.
Two blocks (see `ADDING_A_BLOCK.md` for the mechanics):
- `sites`: sites, buildings, levels, the Sites list and site QR. Depends on `companies`.
- `projects`: projects, Covers, the contract chain, invites and access. Depends on `companies` and `sites`.

Navigation, breadcrumbs, search and quick routes are specified in `navigation.md`. This doc covers the data, ownership and access rules behind them.

## Core rules

- **Every project belongs to one Site.** A site sets out its buildings and levels once; projects tick the parts they **Cover** (§1b). Plans, tasks, RFIs, variations and permissions still belong to the **project**, because that's where the contract chain lives.
- A project has one **host** (root of the contract chain). Companies sit under the company that engaged them (`ProjectCompany.parentId`), forming the chain, e.g. Building Management → Builder → Company C → Company B → Company A → worker.
- Each `ProjectCompany` row is also the **contract** between that company and its parent. Pricing and variations on it are visible only to those two companies.
- **Hosts invite companies, not other companies' workers.** Each company chooses which of its own people work on the project and can set per-project roles (e.g. Foreman on this job only).
- **Safety overrides the chain:** host and main contractor always see everyone on site (inductions, SWMS sign-ons, tickets). Pricing never flows up.
- Every invite, request, approval, decline, placement, move and site-structure change is audit-logged.

## 1. Sites, buildings and levels (`sites` block)

### 1a. Structure

- **Site:** a precinct, shopping centre, school or house. Name, address, optional geofence, site notes (access, hazards: kept with the address so every job there sees them), as separate titled notes (`SiteNote`).
- **Building:** belongs to a site. Either **multi-level** (ordered levels, highest first, e.g. Roof, Level 7 … Ground, Basement) or **single-level** (no levels).
  - A single-level building can be converted to multi-level later; its existing work moves to "Ground".
- **Level:** belongs to a multi-level building. Full name ("Level 5") plus a short label ("L5") for phone breadcrumbs.
- **Zones** inside a level are optional and come later (plant room, east wing). The model leaves room for them.
- **Every level in a building has its own name (decided Nov 2026).** Two levels can't share a name; case and extra spaces don't count ("Level 3" = "level  3"). The server refuses a clash when adding or renaming (`levelNameClashes` in `blocks/sites/address.ts`), and the Add levels and Rename sheets say so before you save. Short names are unique too: a typed one must be free; a worked-out one gets a number added ("Carp", "Carp2"). Levels named the same from before this get a warning on Buildings & levels. Different buildings can still both have a "Level 1".
- **Full set of floors on a building that has some (fixed Nov 2026):** Add levels › A full set of floors skips floors the building already has (usually the "Ground" made when it was given levels) and says so; the new ones above ground go above the top floor and the ones below go under the bottom one. A building with only Ground opens on the full set.
- **Car parking below ground (decided Nov 2026).** Floors below ground are basements ("Basement 2", B2) or car parking ("Parking 2", P2, like the lift buttons). Add levels › A full set of floors asks which; "Parking 3", "Car park 3" or "P3" typed as one level gets P3. A building with basements has **Basements are parking**, which renames every basement at once ("Basement" → "Parking 1", "Basement 2" → "Parking 2"; all or nothing if a name is taken). When renaming a level, its short name follows the name unless you changed the short name yourself.
- **What a floor is used for (decided Nov 2026).** A level keeps its number as its name ("Level 40", L40, as on drawings and lift buttons) and can have an optional **Used for** (`Level.use`): Plant room, Car park, Retail, Office, Residential… suggested, any words fine. It shows after the name wherever floors are listed or picked (`levelLabel`: "Level 40 · Plant room"), and above the level page title; phone breadcrumbs keep the short name. Set it when adding one level or in the level's edit sheet. A name like "Level 40 Plant room" still gets the short name L40.
- **Empty building or floor: start here (decided Nov 2026).** A floor page with no active jobs shows "Nothing on Level 3 yet", and a building page "Nothing in Building A yet", with **Add job** (opens New job with the site and that floor, or the whole building, already ticked: `/jobs/new/<site>/<building>[/<level>]`) and, when Quotes is on, **Add quote** (the `place.start` panel slot, `PlaceStartPanelProps`; other Blocks can add their own button there).
- **Car parks above ground (decided Nov 2026):** floors keep their names (Ground, Level 1…) with Used for **Car park**. Two ways to set several at once: **Set what floors are used for** on a building (pick From and Up to, then any use, or empty to clear; `POST /api/sites/buildings/<id>/levels/use`), and on Add levels › A full set of floors, **Some floors above ground are car parking** with From and Up to, marked as soon as the floors are added (floors already there count too).
- **Archiving and deleting buildings and levels (decided and built Dec 2026; replaces "Deleting a floor").** On Buildings & levels each building (beside Rename) and each floor's row has an **Archive or delete** button (the archive box), for Owners and Admins (`sites.structure.remove`, no grants) of the business that looks after the site. It first asks every Block what's on it (the `placeUsage` manifest hook, `whatIsFiledTo()` in `@grid/core`: jobs whose Covers name it, plan sheets, photos and notes, quotes, report items, gear moves and faults), from any business, finished and Recently deleted things included. A building counts everything on its levels too.
  - **Delete: only one never used** (nothing at all came back). It goes to **Settings › Recently deleted** under "Buildings & levels" (a building with its levels), Put back by an Admin (a floor only if its name and short name are still free in the building), and is removed for good by the clean-up once Recently deleted runs out, asking every Block again first. Deleted ones are left out of the site everywhere (`deletedAt`), and remembered places on them fall back.
  - **Archive: one that's been used**, for a building that's been knocked down or a site part no longer looked after. Refused while an active job (Active or old Quoting, not deleted) covers it; for a floor, a job on its whole building counts too. An archived building or floor (`archivedAt`) stays in `getSite()` marked, so old jobs, their areas, photos, reports and plans still name it and the building and level pages still open (with an "Archived on…" note). It's left out of New job, Covers in Job settings (unless the job is already on it), Move to another floor, the quote place picker and the breadcrumb pickers (`pickable()` in `@grid/block-sites`), and the server refuses new Covers on it. A job on the whole building no longer counts an archived floor as one of its areas (anything filed there shows under Outside current areas). It doesn't count towards a site's buildings, and a house whose granny flat is archived is a plain house again (`isPlainSite()`).
  - **Restore** (same permission) brings it back: on Buildings & levels, archived floors show greyed in their building with Restore, and archived buildings under **Archived buildings** at the bottom; the site page shows the same greyed list with Restore.
  - Archived floors keep their names taken, so a new "Level 3" can't clash with an archived one coming back.

### 1b. Project Covers

- When creating a project (or later in **Project settings › Covers**), the host ticks the buildings and levels it works on. Ranges are quick to pick (L3–L5).
- **Whole building** includes levels added to that building later.
- A single-level building is just ticked on or off.
- Covers drives:
  - which projects appear on a level, and on the level picker's project counts;
  - the project's **Other work areas** shortcut;
  - which area inductions apply (see `inductions-credentials.md` §1).
- Shrinking Covers never deletes work: items on a removed level stay in the project and show under **Outside current areas** on the job page until moved (built Dec 2026, see "Moving a job to another floor").

### 1c. Who owns a site

| Site kind | Created by | Who can edit buildings/levels | Shared with |
|---|---|---|---|
| **Managed** (precincts, centres, schools) | Building management, or a builder setting up the first project there | The **site owner company** (and companies it appoints as site editors) | Every company with a project at the site |
| **Private** (houses, small jobs) | Created automatically from the job address when a company starts a job | The company that created it | That company only |

- **Hosts of projects on a managed site can propose new buildings or levels.** The site owner approves. If the site has no active owner (e.g. the builder that created it has left), any current host can make the change, and it's logged.
- **Claiming a site:** building management can **claim** a managed site a builder created. The current owner approves, or the platform/server admin decides if they're gone. The structure, projects and history stay, and the building induction moves to the new owner.
- **Duplicates:** when someone creates a managed site, existing managed sites at the same address are offered first ("Riverside Health Precinct already exists — request to add a project here?"). Private sites are never offered to other companies.
- Site structure (buildings and levels) is plain fact, like the product catalogue. Visibility of what happens there is controlled per project (§1d).

### 1d. What other companies see at a site

- **Projects you're on:** everything your role allows.
- **Other projects at the same managed site:** the host chooses per project:
  - **Listed** (default on managed sites): name, builder and Covers are visible to people with any project at the site, so trades know who else is on Level 5. Nothing inside it (plans, people, tasks) is visible.
  - **Unlisted:** invisible to anyone not on the project.
- **Archived projects** at a level show only as a count ("13 Archived") to people who aren't on them. Their names are visible only to companies that were on them.

### 1e. Automatic sites and archiving

- **Small jobs:** starting a job at an address creates a hidden **private site** with one single-level building ("House"). The Building and Level crumbs hide themselves, so a house reads `12 Smith St ▾ › Switchboard Upgrade ▾`.
- **Converting:** a private site can be given more buildings or levels later (granny flat, second storey) without moving any work.
- **Archiving:**
  - A site **archives itself** when its last active project (for the viewing company) closes.
  - Starting a new job at an archived address **reactivates** that site instead of creating a duplicate. Earlier jobs and site notes come back with it.
  - **Earlier jobs live on the site page, never inside a project.**
- **Sites list:** Active · Mine · Archived tabs, search by address, client or site name, most recently opened first (see `navigation.md` §4).

### 1f. Site QR code (gate sign)

- **One QR per site** for the gate sign, plus an optional **per-project QR** for a project's own induction pack.
- Scanning the site QR opens the site's join page: address, site basics, emergency info, and the **listed** projects there, so the person picks the project they're working on.
- Scanning a project QR skips straight to that project.
- Both only let someone **ask** for access (§3). Codes use the route-code system in `navigation.md` §7, can be regenerated (the old code stops working), given an expiry, or switched off.

### 1g. Project setup (host)

- Create project: name, site (pick an existing site, create a managed site, or let a private site be created from the job address), Covers, then plans.
- **Client (Nov 2026):** a job's client is picked from (or added to) the shared Clients list (core `clients` Block, see `quotations-block.md` §1). `Project.clientId` points at it; `Project.clientName` is a copy of the name for lists and search, kept in step by the `clients.renamed` event. Picking a client with an address fills in an empty job address. Jobs made before this got a client record each (matched by name) in the migration.
- Host's own staff are added directly (same company).

## 2. Inviting a company

From the project **Team** tab → "Invite company" (`ActionButton` in the header; icon-only on phones). Host:

- **Finds the company:** search existing companies by name or ABN, or enter an email for a company not on the app.
- **Sets terms:** trade/scope, whether they may subcontract (`canSubcontract`), which documents/plan sets they see, optional discipline ownership (e.g. E-series sheets, approval-required or trusted).

Compliance: the host/parent can attach **required compliance items** (insurances, licences, subcontractor statements) to the invite; until met, the company is "Compliance pending" with site basics only. See `inductions-credentials.md` §12.

Then:

- Company on the app → its Owners are notified and **accept or decline**. Nothing is shared until accepted.
- Company not on the app → email with a sign-up link. They create their account + company (trade preset), and the invitation is waiting.
- Company Owner/Foreman then picks which staff work on the project.
- Subcontracting companies invite their own subs the same way, so the chain builds itself.
- Invitations expire (default 14 days); host can resend or cancel.
- Removing or finishing a company revokes its people's access; its markups, RFIs and history stay in the project.

**Guests:** host can invite an individual (client, consultant, certifier) as a view-only guest on chosen plans and reports, with no company needed.

## 3. QR codes: requesting access when nobody has assigned it

- The **site QR** (gate sign) and optional **project QR** are described in §1f. On the site QR, the person picks a listed project first; unlisted projects can only be joined through their own project QR or an invite.
- Scanning opens the app (or the website if the app isn't installed), via the route-code rules in `navigation.md` §7.
- **A QR code only lets someone ask for access; it never grants it.**

Routing:

| Situation | Request goes to |
|---|---|
| Has account, company already on project | Their own company's Foreman/Owner |
| Has account, company not on project | Host, as "Company X wants to join" (see §4) |
| Has account, says which company engaged them and that company is on the project | That engaging company directly; host notified and can override |
| No account | Sign up on the spot, join or name their company → one of the above |

- **While pending:** the worker sees site basics only (address, site contacts, emergency info, induction details). No plans, markups or documents.
- Approver sees name, email, company and scan time.
- Approvals are fast: approve from the push notification; Foremen can approve several pending requests at once (e.g. at pre-start).
- Safeguards: approval always required, rate limiting on repeat requests, optional location check (request must come from near the site).

## 4. Placing a company in the chain (host)

When a company's request reaches the host, the host chooses where it sits:

- directly under the host, or
- under the builder or any company already in the chain, using a **chain picker** that shows the tree.

**Placement needs the parent's consent.** Placing Company A under Company B creates a contract link B must agree to:

1. Host proposes the placement.
2. Company B's Owner/Foreman confirms ("Company A is our subcontractor") and sets the terms (scope, may subcontract, documents shared), or declines with a reason, which returns the request to the host.
3. Company A accepts the project; A's Owner approves the worker if they haven't already.
4. Worker gets access according to what B shares.

**If the parent is slow to respond:** host can give A temporary access directly under the host, marked **"Placement pending: Company B"**. It gets site basics and safety only, so the worker can do inductions and sign the SWMS on day one. Once B confirms, A moves under B and B's sharing rules apply.

**Why the host can't place a company unilaterally:** B would become responsible for a company it never engaged; "Up the chain" visibility would expose A's work to B (and B's upward) without consent; and the chain must match real contracts for disputes.

## 5. Moving a company to a different parent

- Host can move a company mid-job; the **new parent must confirm** (same as §4).
- Kept: the company's markups, RFIs and history.
- Recalculated: visibility for the new chain (`ancestorIds`).
- Stays put: **variations remain on the old contract** they were raised on, because pricing and approvals belong to that agreement.
- The old parent is notified.

## Data model sketch (to refine at build time)

`sites` block:
- `Site`: `kind` (`MANAGED | PRIVATE`), `ownerCompanyId`, `name`, `address`, `addressKey` (normalised, for duplicate checks), `geofence?`, `createdById`. Site notes are `SiteNote` rows (siteId, companyId of whoever added it, title, body, sort, soft delete); the old `Site.notes` text became one note called "Site notes" (migration `20261114170000_site_notes`). Archiving is per company (`SiteCompanyState`).
- `SiteEditor`: `siteId`, `companyId` (companies the owner appoints to edit structure).
- `Building`: `siteId`, `name`, `kind` (`MULTI | SINGLE`), `order`.
- `Level`: `buildingId`, `name`, `shortName`, `order` (highest first). `Zone` later: `levelId`, `name`.
- `SiteStructureProposal`: `siteId`, `proposedByCompanyId`, `change Json`, `status`, `decidedById`.
- `SiteClaim`: `siteId`, `claimingCompanyId`, `status`, `decidedById`.
- `SiteCompanyState`: `siteId`, `companyId`, `archivedAt?` (auto-set when the company's last active project there closes).
- `UserSiteLocation`: `userId`, `siteId`, `buildingId?`, `levelId?`, `projectId?`, `updatedAt` (where you last were on each site; follows the user across devices).
- QR and short links use the shared `RouteCode` table (`navigation.md` §8).

`projects` block:
- `Project`: add `siteId` (required), `listing` (`LISTED | UNLISTED`, default LISTED on managed sites, UNLISTED on private).
- `ProjectCover`: `projectId`, `buildingId`, `levelId?` (null = whole building, including future levels).
- `UserProjectLevel`: `userId`, `projectId`, `levelId`, `updatedAt` (last level used on a project; where search results land).
- `ProjectReference`: `projectId`, `companyId`, `label`, `value` (each company's own job/PO number; only that company sees and searches it).
- `ProjectCompany`: add `status` values `INVITED | PENDING_PARENT | PENDING_PLACEMENT | ACTIVE | COMPLETED | REMOVED`, `invitedById`, `termsJson`, `expiresAt`.
- `ProjectInvite`: company or email target, terms, expiry, status.
- `ProjectAccessRequest`: requester, project, claimed company, claimed engaging company, routedTo (company), status, decidedBy, location check result, `viaCode` (site or project QR).
- `PlacementProposal`: child company, proposed parent, proposedBy, status, decision note.
- `ProjectMember`: user, projectCompany, optional project role override.

## Build order (solo first, see `roadmap.md`)

**Sites & Jobs is core** (decided: option 1 in `roadmap.md`, "Grid, Blocks and the Store"). Both `sites` and `projects` are written as Blocks but marked `required: true`, so every business has them, they show in the Store with a Core badge, and other Blocks can rely on them.

**2a. Jobs on sites (sole trader):**
1. `sites`: Site, Building, Level; private auto-sites from a job address; Sites list (Active/Mine/Archived); site page with earlier jobs and site notes; breadcrumbs and pickers.
2. `projects`: Project with site and Covers, Other work areas, project listing field (stored now, used in 2b). Each job gets one `ProjectCompany` row with your company as host, so the chain exists from day one.
3. Jump to search and route codes for sites and jobs (`navigation.md` §6–7).

**What 2a built, and decisions made while building it:**
- Blocks `sites` ("Sites") and `projects` (shown as "Jobs"), both `required: true`. The code keeps "project"; screens say "job".
- **Private sites** come from the job address (`addressKey` matching: "Street"/"St", state names, unit numbers). The same address reuses the company's site, reactivating it if archived. A new one gets one single-level building, "House".
- **Per-company site state** (`SiteCompanyState`): active/total job counts, archived date and search keywords (client and job names), kept up to date by the projects block. This is what the Sites list reads.
- **Job numbers:** `ProjectReference` with label "Job no.". Blank means the next one (J-1001, J-1002…); a typed number must be unique within the company. **New job** shows the number the job will get, with a **Use my own number** button that opens the box (empty still means the next number); the number is worked out again when saved (decided Nov 2026).
- **"Mine" tab** = sites you've opened, until phase 7 adds people on jobs; hidden while solo.
- **New site before any job (decided Nov 2026):** the Sites list shows **New site** to anyone with `sites.create`, sole traders included (it was team-only). It makes a managed site with no jobs, goes straight to Buildings & levels, and the site shows under Active until it's used.
- **Structure editing:** add buildings (single or multi-level), add a full set of floors in one go (roof, levels, ground, basements) or one level above/below, rename, reorder, convert single → multi-level (creates "Ground" and emits `sites.building.converted`). Deleting buildings and levels is not built yet (needs a "what's on it" check across Blocks).
- **Quick routes:** `RouteCode` table (core), `/go/<code>` page, Copy link on site and job pages. Blocks declare `routeTargets` in their manifest.
- **Jump to:** `/jobs/search`, the header search (a box with Ctrl K from tablet up). Matches job numbers (exact first, "1042" finds "J-1042"), job names, clients, sites and addresses.
- Not yet: the camera scanner (Scan is still a placeholder page), plan sheets and quotes in search (they come with those Blocks), and "Outside current areas" (needs work items).

### Job storage, the Jobs table and archiving (decided Nov 2026, phase 2e)

Why: on a home server the disk is finite. The owner needs to see what each job uses and win space back from finished jobs **without losing anything**.

**Build order:**
1. Storage per job and the Jobs table.
2. Archive job.
3. Export job as a ZIP (the handover pack).
4. Later, only if space really runs short: Import, and moving archived originals to a second disk.

**1. Storage per job**
- Every Block that keeps files for a job reports them through a manifest hook, `jobStorage` (lazy, like `placeUsage`). It takes a business and a list of job ids, and returns one line per kind of thing: label, count, **originals** (bytes), **viewing copies** (bytes), **in Recently deleted** (bytes), and how many copies aren't measured yet. Core doesn't know about photos or plans; new Blocks (Sign-offs, Assets) add their own line.
- Every Block in the build is asked, even one the business has switched off: its files are still on disk.
- **Originals** are what people uploaded and can't be made again. **Viewing copies** are what Grid makes from them and can make again: photo thumbnails and full-screen copies, plan tiles, document page pictures and spreadsheet data. They're kept apart because copies are often bigger than the originals (a plan set at High is many times its PDF).
  - Photos: photo files and their thumbnails and full-screen copies.
  - Plans: sheets, revisions, the uploaded PDFs and images (a PDF shared by several sheets is counted once), and tiles.
  - Documents: the job's own documents and their versions, and page pictures and spreadsheet data. Library documents pinned to a job aren't counted: they belong to the library.
- **Measuring copies:** plan tiles and document pages live in the cache folder, so their size isn't in the database. Each render now records its size (`cacheBytes` on `PlanVersion` and `DocumentVersion`). Renders from before this have none: a nightly job in each Block (`plans.measure`, `documents.measure`, 3:30 am) measures those once. Until then the card says "not measured yet".
- **Where it shows:** a **Storage** section in the job's **Settings** (`/jobs/<job>/settings`, moved off the job page Nov 2026), for people with `projects.complete` (they finish, reopen and archive jobs). It shows each line, the total and the copies. The Settings button shows for them even without `projects.edit`; the details form then stays hidden.

**The Jobs table** (`/jobs`, menu **Jobs** under More)
- Every job of the business, one row each: job number, name, client, address, status (Active, Finished, Archived), started, and the counts from the Blocks (photos, plan sheets, documents). For people with `projects.complete` it also shows the size.
- Search (job number, name, client, address), status tabs (Active · Finished · Archived · All), and sort by any column ("Biggest first" is one tap). On a phone each row is a card; the table is for tablet and desktop.
- Sizes are worked out when the page loads (sums in the database, no disk reads). If that's ever slow with thousands of jobs, keep a nightly per-job total instead.
- Not won jobs (closed by hand) and old Quoting jobs show only under All, with their badge.
- Active jobs that haven't started show **New** or **Quoted** before their second status, and the Active tab's filter has **New** and **Quoted** first ("Job first, then quote").
- **Filters dialog (Dec 2026).** The search box has a Filters icon button inline on its right; every filter and **Sort by** (Newest, A to Z, Biggest, on every screen size) sit in a Filters dialog (a bottom sheet on phones, a centred dialog from tablet up) with Clear all and a Show N jobs button. Each filter is a drop-down (changed from chips, 15 Dec 2026, to keep the list short), two to a row from tablet up: one-choice ones (Show, Active jobs that are, Started, Sort by) are Grid's themed drop-down with counts in brackets ("Active (4)"); the rest are a drop-down with tick boxes, each choice with its count, the box saying what's picked ("Any", "Unpaid, Overdue", "3 picked"), Clear <group> at the bottom, and a Find box once there are more than 8 choices. Escape closes an open drop-down, not the dialog. The button carries a count of filters on, and each one shows as a chip under the search box with an X to take it off. Sorting isn't counted as a filter, and Clear all keeps it. The Sites list (`docs/navigation.md` §4) and the Quotes list (`docs/quotations-block.md` §5b) have the same; the pieces are in `@grid/ui` (`packages/ui/src/filters.tsx`), for any list that wants them.
- **What the dialog has, top to bottom (decided and built 15 Dec 2026):**
  - **Saved filters**: a drop-down of the person's own named sets (below), shown once there's one.
  - **Show**: Active · Finished · Archived (once there is one) · All. **Active jobs that are**: New, Quoted, Scheduled, To be booked… (only on Active).
  - **Started**: Any time, This week (Monday to Sunday), This month, This financial year (1 July to 30 June), or Custom with From and To (either can be left empty).
  - **Client** (and No client), **Suburb** (from the site's address parts), **Assigned to**, **Money**, **Quote**, **Loose ends**, **Lead source**, each a drop-down with tick boxes. Any ticked choice in a group will do; every group must match. Each count is what that choice would give with the other filters as they are.
  - **Sort by.**
- **Where the groups come from.** Jobs' own: Client, Suburb, and Lead source (the job's own, else its client's; only for people with `clients.view`), in `blocks/projects/filters.ts`. Other Blocks add theirs through the core **`jobFilters`** hook (`ListFilterGroup` in `@grid/core`: a key, title, order, choices and which jobs have each; groups with the same key are joined, so two Blocks can share one), asked only when the business has the Block on:
  - **Money** (Invoices, `invoices.view`): Ready to invoice (finished, nothing approved yet: no invoice or only a draft), Unpaid (sent, part paid, or waiting for Xero), Overdue, Paid (every approved invoice paid in full).
  - **Quote** (Quotes, `quotes.view`): No quote, Draft, Sent waiting, Accepted, Declined or expired. A job has each of its quotes' statuses, Variations included, so a sent Variation turns up when chasing quotes.
  - **Assigned to** (Scheduling, teams only, hidden while solo): the people with a visit booked or done on the job, you first ("(me)"), since a job has no person of its own yet. When jobs get their own people (Phase 7), this answers from them instead.
  - **Loose ends** (Reports: Report not sent, meaning one still in draft; Checklist: Checklist items left).
- **In the web address, remembered, saved.** Filters and sorting live in the address (`/jobs?tab=all&money=toInvoice&suburb=Coburg`, a group with more than one chip repeats its key), so a filtered list can be bookmarked or made a Home shortcut, and Back returns to it. Opening `/jobs` with nothing in the address puts back the filters last used **on this device** (kept in the browser per business, never the search words). **Saved filters** are the person's own, per business (`SavedFilter` in the core `companies` Block: list, name and the address's filters, sorting included; `GET/POST /api/companies/current/saved-filters`, `DELETE …/<id>`; written to the Activity log). **Save** is an icon-only button beside the dialog's close button: it opens a name box at the top of the dialog, starting from what's on ("All jobs · Ready to invoice"); the same name again replaces it. When what's on is already saved the icon is filled, and tapping it shows "Saved as …" with **Delete**. Saved filters show as chips under the search box (lit when on; tap again to take them off) and in the dialog's Saved filters drop-down. Deleted with the business.

**2. Archive job** (`projects.complete`)
- Only a **finished** job can be archived. It stays `COMPLETED` with `archivedAt` set; the screens call it **Archived**.
- **Archiving keeps:** every original, every markup, pin, scale and sign-off (they're data, not pictures, so they land in the same place when redrawn), and the small thumbnails (photo thumbnails and plan sheet thumbnails, a few MB a job) so the photo grid and sheet list still show straight away.
- **Archiving deletes:** the big viewing copies (plan tiles, document page pictures and spreadsheet data). Photo full-screen copies are kept: they're small next to the originals, so dropping them would win little.
- **Opening an archived job is a quick look, not a restore.** The status stays Archived, with a banner: "Archived · Restore to work on it". It's read-only, like a finished job. Viewing copies are drawn **only for what you open, as you open it**: one sheet, one document. There's a "Getting this sheet ready…" wait of a few seconds at Medium, and up to a minute or more at Extreme.
- **Temporary copies:** each copy drawn for an archived job records when it was last opened. The nightly clean-up deletes those not opened for **1 day**; the day restarts each time it's opened. The time is a setting in **Settings › Storage**: 1, 3 or 7 days, default 1.
- **Restore** (`projects.complete`): clears `archivedAt`. The job goes back to Finished and everything is redrawn in the background, kept for good. Reopening an archived job restores it first.
- Written to the activity log: archived, restored.

**What parts 1–2 built (Nov 2026):**
- **Storage hook:** `jobStorage` in the manifest (`JobStorageLine` in `@grid/core`). Photos, plans and documents each report:
  - count, originals and copies;
  - `archiveBytes`, what archiving frees;
  - Recently deleted, and copies not measured yet.
- **Measuring:** `folderBytes()` in `@grid/db` measures a cache folder, and each render records its `cacheBytes`. `plans.measure` and `documents.measure` run at 3:30 and 3:35 am.
- **Where it shows:**
  - the **Storage** section in the job's Settings;
  - the **Jobs** table at `/jobs` (More menu). Sites stays highlighted there too, because job pages are under /jobs. The Archived tab shows once a job is archived.
  - The API is `GET /api/projects/table` and `GET /api/projects/<id>/storage`.
- **Archive job / Restore job** are on a finished job's page:
  - `POST /api/projects/<id>/archive` and `/restore`, for `projects.complete` and the host only, written to the activity log.
  - They send the events `projects.archived` / `projects.restored`, and Plans and Documents queue `<block>.archive` / `<block>.restore` jobs to drop or redraw their copies.
  - Reopening an archived job restores it.
- **Opening an archived job's copies:**
  - Plans: `PlanVersion.tilesDroppedAt` and `openedAt`. The viewer calls `POST /api/plans/version/<id>/open` for each revision it shows.
  - Documents: `DocumentVersion.copiesDroppedAt` and `openedAt`. Opening the document page does it (`getDocument` with the version on screen).
  - Photos don't change: they have no dropped copies.
- **Nightly clean-up:** it asks each Block's `dropArchivedCopies`, shown as `archived-copy` in the history, and respects dry run. **Settings › Storage › Keep redrawn copies of archived jobs** is 1, 3 or 7 days (`archivedCopyDays`, default 1).
- **Read-only:**
  - Adding plans or documents to an archived job (upload, new version, pin) is refused with "Restore it to add…".
  - Photos and notes are already read-only on any finished job.
  - Markups on an archived job's plans aren't blocked yet. They're tiny and kept anyway.
- **Redraw plans/documents** (Settings › Plans & PDFs) skips dropped copies, so it doesn't undo archiving.

**3. Export job as a ZIP** (the handover pack). **Moved to later (Nov 2026):** the owner decided archiving and the storage clean-up cover the storage worries; Export stays a maybe for a future handover feature.
- Photos in area folders, plans by sheet and revision, the job's documents in their folders, and a PDF summary (job details, counts, the photo report). Made in the background; a link to download it, kept for a week in the cache.
- It's a copy for the client, the builder or a shelf. It isn't a way to take a job out of Grid: the job stays.

**4. Later, not now:** Import (rebuilding every Block's records from a ZIP, across Grid versions) and "export then remove". They're a lot of work, and the ZIP would become the only copy, outside the backups. If archiving isn't enough, the next step is a setting that keeps archived jobs' originals on a second, cheaper disk or share, still inside Grid.

### Deleting a job (decided Nov 2026, changed Dec 2026: empty jobs only)

Only a job set up by mistake can be deleted. A job with work in it is finished and archived instead, never deleted. Part of **Recently deleted** (`docs/recently-deleted.md`); the server checks each safety again:

- **Empty jobs only, at any status.** Nothing stops it but what's in it: photos and notes, plan sheets, documents, handover lines, quotes or invoices (even draft invoices), booked or done visits, ticked checklist items. **Draft and voided quotes don't stop it** (decided Dec 2026): they go to Recently deleted with the job, at the same time (`projects.deleted`), and come back when it's put back (`projects.putBack`). Each Block answers through its `inUse` hook. Things already in Recently deleted don't count (they go with the job). If anything's there, the box lists it and points to Finish and Archive. Deleting archived jobs with work in them (Nov 2026) was taken out.
- **Where:** its own **Delete this job** section at the bottom of the job's **Settings** page, away from the everyday buttons.
- **Owners only:** `projects.delete` has no grants, so only Owners have it unless a custom role is given it.
- **The business running the job, and nobody else on it.** If another business is on the job it can't be deleted. An old Quoting job (before Dec 2026) can't be deleted on its own: it goes with its quote. A Not won job is deleted like any other.
- **Typed confirmation:** the **job number typed exactly** (the name, for a job with no number) and **"I understand"** ticked. The Delete button then waits 3 seconds before it works.
- **Recently deleted first.** `Project.deletedAt` (and `deletedById`) hides the job straight away, everywhere a job is looked up. Owners see it in **Settings › Recently deleted** with **Put back**, which makes it the job it was again (its client and site must be there), until Recently deleted runs out (Storage settings, 30 days by default).
- **Then removed for good** by the nightly storage clean-up: every Block's `purgeProject(projectId, companyId)` hook removes its records for the job (dependent Blocks first) and returns its files' ids; the clean-up removes those files and writes "removed for good" to the log. Its job number is never given out again (`NumberFloor`).
- In dry-run mode the history lists the job ("Deleted job") and nothing goes. Each step is in the activity log: deleted, put back, removed for good.

### Job first, then quote (decided and built Dec 2026)

Out on real jobs you usually need the job first, to take photos and notes, then price it. So the job comes first and the quote is made from it (this replaced Quoting jobs, below).

- **Every quote is on a job.** `Quote.projectId` is always set for new quotes. A quote started from the job's **Quote card** is for that job, with its client and address filled in. A quote started from the Quotes list (or **Add quote** on an empty floor, or an uploaded PDF) makes its job first, at the site picked or the address typed, so it needs one of those.
- **One main quote per job.** A new main quote (or attached PDF) is only allowed when the job's last one was declined, expired, withdrawn or voided (Void and redo makes its new draft on the same job). Changes once it's sent or accepted are **Variations** (built Dec 2026, `docs/quotations-block.md` §5a), listed under it.
- **New, Quoted, Active.** A job made from now on starts **New** (`Project.stage = "NEW"`), shows **Quoted** once a quote is sent (`"QUOTED"`), and **Active** (`stage` null) once a quote is accepted (online, by hand, or uploaded as accepted). It's still `ACTIVE` underneath the whole time, so photos, visits, Home, the Sites list and every other Block work on it from day one: the word just replaces "Active" on the job page ("New • To be booked"), the Jobs table, job lists and Jump to.
- **Work started counts too.** A visit marked done or an invoice made turns it Active even with no quote (a call-out invoiced straight away). Finishing a job does as well.
- **Only forwards.** New → Quoted → Active. The one step back: a declined, withdrawn or voided quote takes a Quoted job back to New. Once Active it stays Active.
- **Lost quotes don't close the job.** A declined, withdrawn, expired or voided quote leaves the job open, ready for a new quote. The Owner closes a lost job by hand with **Close as not won** (`projects.complete`, at the bottom of the job page, only while it's New or Quoted): status `NOT_WON`, everything kept, out of the Sites list and the site's counts, under Jobs › All. **Open job again** puts it back; accepting a quote for it opens it again too.
- **The Quote card** (`job.money`, after the link cards) lists the job's quotes, newest first, with status and total, and a **+** menu with what can be added right now: **New quote** and **Attach a quote PDF** while there's no live main quote, then **New variation** once it's sent or accepted (New Estimate joins it when it's built). Variations show under their main quote. The + is always outlined, the same as the Invoices and Visits cards' (Dec 2026). **Attach a quote PDF** moved here from the full-width button above Finish job (`job.actions`).
- **The quote screen** has a **Job** button beside PDF, back to its job.
- **Quotes from before:** when the server starts (`blocks/quotes/onto-jobs.ts`) old Quoting jobs become ordinary jobs with a job number (New or Quoted from their quote), and quotes with no job get one: drafts New, sent ones Quoted, accepted ones Active, declined, withdrawn, expired or voided ones closed as Not won. Quotes in Recently deleted are left alone. A quote with no site and no address can't get a job: it's logged and tried again next start, and Take-off or accepting it still make one. Jobs that already existed stay Active.
- **Deleting a quote** leaves its job (it holds the photos and notes). An empty job can be deleted on its own, and its draft and voided quotes go with it ("Deleting a job").
- **Planned in** `blocks/job-first-quotes-plan.md` (the Grid project docs).

### Quoting jobs (decided Nov 2026, built in phase 4c part 2; replaced Dec 2026 by "Job first, then quote")

No longer made: kept here for what older jobs were. A quote that needed plans (for a take-off) before the work was won got a hidden job to hold them.

- **When:** tapping **Take-off** on a quote that had no job.
- **What it was:** an ordinary job with status `QUOTING` and no job number, linked from the quote (`Quote.projectId`), kept out of the Sites list, the site's active jobs, Home and the site's counts.
- **Won:** accepting the quote turned the job `ACTIVE` with a job number. **Not won:** a declined or withdrawn quote closed it as `NOT_WON` by itself; that's done by hand now.
- Old Quoting jobs are opened as ordinary jobs when the server starts (above). The `QUOTING` status stays in the schema for them.

**2b. Multi-company (when teams and builders come on):**
4. Invites, chain, placement and moves (§2, §4, §5).
5. Site and project QR access requests (§1f, §3).
6. Managed-site ownership: editors, structure proposals, claims, duplicate checks.

### Job page layout (decided Nov 2026, phone first)

The job page is a short overview; anything long opens its own page.

- **Header:** the job's name on one line (ending in "…" when it's too long; the breadcrumb has it in full), then the status chip ("Active • Scheduled · Next Mon 30 Nov") on its own line, then the job number, with the same 8px gap between each (the client isn't repeated there: it's a tappable line in Details); Copy link and Settings sit level with the middle of the three lines. `PageHeader` takes a `status` for this; pages without one look as before.
- **Link cards:** the Checklist (in `job.top`), Plans, Photos & notes, Documents, Handover and Site notes are small matching cards (`CardLink`) that open their own page. Photos & notes shows its counts and one row of the newest photos; the full feed is at `/photos/job/<job>` (see `docs/photos-block.md`).
- **Quick buttons** (decided Nov 2026) sit straight under the header, in a row of four equal slots (`QuickButtons` with `QuickTile`s; always four, so a tile is the same size however many there are and a site's lone Directions is one quarter wide): **Call** (the client's number, else their business's; left out when there's none), **Directions** (Google Maps with the address, like Details), then **Photo** (`/photos/capture/<job>`, filed against this job) and **Note** (the Photos & notes page with Add note open) from Photos through the `job.quick` slot, only on active jobs for people who can add photos.
- **Add more** (decided Nov 2026): a Block with nothing on the job yet shows no card; it offers a chip (`AddMoreChip`: "+ Plans", "+ Photos", "+ Documents", "+ Handover", "+ Checklist") through the `job.addmore` slot instead, and Site notes adds "+ Site notes" when the site has none. They sit together in one **Add more** card after the link cards, which hides itself when nothing's left to add; once something's added, the normal card shows. Only for people who can add it.
- **Order on a phone:** status banners, quick buttons, Details, Visits (`job.visits`, date cards), then `job.top` (Checklist, Assets on site), the work area chips, the link cards, then `job.money` (the Quote card, with its **+** menu: "Job first, then quote", then Invoices, then Reports; Invoices moved here from `job.top` so the Quote sits above it, Dec 2026), then Site notes, then **Add more**, always last just above the buttons (Dec 2026), then `job.actions` (full-width buttons just above **Finish job**, the same style and height; none at the moment) and Finish job, then **Close as not won** or **Open job again** (Details is at the top, see below). Every small card's top row is the same 60px, so a card with a button there (Invoices' **+**, New invoice as an icon only; the Quote card's **+**) has 8px around its 44px button. Full-size cards in the job page's columns (Visits, Assets on site) take the small cards' corner (`rounded-xl`, set once on the columns), so the whole column matches in the Grid and Soft looks. Panels in one slot keep Block order (`apps/web/src/blocks.tsx`).
- **Site notes** on the job page is a small card with just the count ("4 notes"; with none it's "+ Site notes" in Add more). It opens the site's notes page, `/sites/<site>/notes/<job>`, with search, add, change and reorder; its back link returns to that job. The Site page has the same small card, opening `/sites/<site>/notes` with its back link to the site (decided Nov 2026, replacing the full list there).
- **Storage** lives in the job's Settings, under the details form: it's admin, not day-to-day.
- **Materials markup** (Dec 2026, Quotes through the `job.settings` slot): this business's markup for everything on the job, between the details and Storage, for people who see costs; see `materials-block.md` §8.
- **Details** is one line each with an icon in place of a label: the address, the client (to their page), Started, and Covers on bigger sites. The job number isn't repeated (it's under the title). The address stays on one line ("…" when too long). Tapping it **copies it** ("Copied" shows for two seconds; the phone's clipboard, else the older copy command when Grid is opened over plain http, else it's shown to copy by hand). **Directions** is a quick button: Google Maps with the address filled in (`https://www.google.com/maps/search/?api=1&query=…`, a new tab so the installed app stays put; the Maps app takes it on a phone). Decided Nov 2026, for both the job and Site pages. Phones and tablets show it at the top, under the status banners, for when you pull up to the job; wide screens keep it in the side column. On wide screens the side column (Details, Site notes, Attach a quote PDF, Finish job) stays in view while the left column scrolls.
- Still to decide: the order inside `job.top`.

### Site page layout (decided Nov 2026)

The Site page matches the job page, same for same:

- **Header:** the site's name, with **Copy link**, **Settings** and **New job here**. The address isn't repeated under the name (it's in Details).
- **Quick buttons:** **Directions** (Google Maps with the address), straight under the header, as on a job.
- **Details:** at least as tall as the small cards (60px, the address in the middle when it's the only line), one line each with an icon: the address (tapping it copies it, as on a job), the buildings and levels on bigger sites, and "Managed site" for those. Phones and tablets show it at the top; wide screens put it in the side column.
- **Site notes:** a small card with the count, opening `/sites/<site>/notes` (back goes to the site). With none, people who can add notes get "+ Site notes" in an **Add more** card.
- **Settings** (`/sites/<site>/settings`, Sites Block, for the business that owns the site with `sites.structure.edit`): Name & address and the Buildings & levels link, moved off the Site page like Storage moved to Job settings.
- **Wide screens:** two columns like the job page: buildings and jobs on the left; Details and Site notes on the right, staying in view while the left scrolls. Cards have no outline and the small cards' corner.
- Only Directions in the quick buttons: a site has no client to call, and Photo and Note belong to a job.

### On site now (decided Dec 2026)

Home's **On site now** (the widget and the Overview line) says where you are by what you've booked, not by the last page you opened:

1. **Checked in** (Phase 7's `attendance` Block, not built yet): the job you're checked in to wins.
2. **Your schedule:** your own visit on right now (assigned to you, not cancelled; tentative counts), **only during its booked times**: booked 8:00–12:00, it's "On site now" from 8:00 to 12:00 (at 8:01 you're on Job #1), then not. Two on at once: the one that started last. It shows the job, the address, the visit's label and "until 12:00 pm", and **Carry on** opens the job.
3. **Nothing on:** no "On site now" title; the card's heading is a short **greeting** with a message under it, the same all day and a different one tomorrow, picked for the day: nothing booked today (**Paperwork day?** "Nothing booked today."), a gap before a later visit (**Smoko?** "Got a gap in the day!") or today's visits done (**Nice work** "That's today's visits done."). With a visit later today, **Next: 1:00 pm · Job #2** sits under it. The titles and messages live in `GREETINGS` in `blocks/projects/service.ts`. When Home also has the **Today** widget, the greeting becomes Today's heading (with today's visits under it) and On site now draws nothing, so there's one card, not two (a widget can return `false` when another on the same Home shows it).

Blocks say where someone is through the core **`whereNow`** hook (`here`, `next`, `visitsToday`); Scheduling answers from visits, and the check-in Block will answer with `source: "checkin"`, which beats the schedule. The last page you opened (`UserSiteLocation`) is still kept, but only for coming back to where you were on a site. The Photos camera page picks the job you're on now, else your next one today.

### Finishing with things left (decided Nov 2026)

**Finish job** first asks the Blocks what's still open on the job (the core `jobLeftovers` hook; `GET /api/projects/<job>/leftovers`): unticked checklist items (checklists) and visits still booked (scheduling). With nothing open it's the usual "Finish this job?". Otherwise it lists them ("2 checklist items not done · Fit off GPOs · CES", "1 visit still booked · Fri 4 Dec, 1:00 pm – 3:00 pm · Test & CES") with three ways out, each saying what it does:

- **Mark all done and finish**: ticks the items (as the person finishing, so the history says who), marks visits on or before today done, and cancels visits still to come (Grid won't mark a visit done before its day).
- **Cancel schedule and mark as completed** (or **Finish anyway** when there's nothing still to come): cancels visits still to come, since a finished job keeps nothing on the Schedule; the checklist and earlier visits stay as they are.
- **Go back.**

The status change sends `tidy: "done" | "leave"`; each Block tidies its own (with its own audit entries) before the job finishes, and only an active job is tidied.

### Job checklist (decided and built Nov 2026)

A to-do list on each job, ticked off as the work gets done. Its own optional Block, `checklists` (Checklist in the Store), on for every business by default (the preset, and the migration for businesses that already existed).

- **Where:** a small **Checklist** card at the top of the job page, above the work areas, showing how far along it is ("2 of 5 done", or "Add the first item"); it's for the whole job, not one level. The list itself is on its own page, `/checklists/job/<job>` (decided Nov 2026, so a long list doesn't stretch the job page), with a back link to the job. Blocks put things at the top through the **`job.top`** panel slot (props `JobTopPanelProps` from `@grid/block-projects`). Not on a quote's job (Quoting / Not won).
- **Ticking:** tap the item. It records **who and when** ("Sam Lee · Today, 2:14 pm"; the name is kept with the tick, in case they leave the team) and goes to the bottom under **Done (n)**, folded away while there's still something to do. Tapping a done one puts it back. Two people ticking at once keeps the first tick.
- **Who can do what** (two permissions, so roles can split them):
  - `checklists.items.tick`, **Tick checklist items**: Owner, Foreman, Employee and Viewer, i.e. anyone who can see the job.
  - `checklists.items.manage`, **Add and remove checklist items** (and rename them): Owner, Foreman, Employee.
  - **Apprentices and trainees** are a custom role (Settings › Roles: copy Employee, switch "Add and remove checklist items" off), given to them on the Team page. They tick but don't change the list. Decided: set on the Team page by an Owner, never on your own Profile.
- **Adding:** the box at the bottom. Enter adds; several lines (typed with Shift+Enter, or pasted from notes) add one item each, with bullets, numbers and tick boxes taken off (`blocks/checklists/lines.ts`). New items go at the end.
- **Edit** (top right of the list, for those who can manage it): rename in place (saves when you leave the box) and a Bin on each. No reordering yet.
- **An archived job's list** is kept as it was: it can be read, not changed. A job's list goes when the job is deleted for good, and with a deleted business.
- Every add, rename, tick, untick and removal is in the activity log. The list belongs to the business that wrote it (`ChecklistItem.companyId`), ready for shared jobs in the contract chain.

### Addresses (decided and built Nov 2026)

Every address in Grid is kept in parts, so a later Analytics Block can count work by suburb, and every screen treats addresses the same way.

- **The parts:** `street` (unit, number and street: "2/12 Smith St"), `suburb`, `state` (short: "VIC"), `postcode`, `country` ("Australia" is left out when shown), and from Google `placeId`, `latitude`, `longitude`. Tables with an address: `Site`, `Client`, `ClientBusiness`, `DocTheme` (Branding), and `Quote` with `site` in front (`siteStreet`, `siteSuburb`…). Migration `20261127100000_address_parts`. `Site` has an index on `(suburb, postcode)` for counting.
- **The suggestions list** (Your sites, then Google's Addresses) opens straight under the address box, over the parts, and is drawn outside the card (into the open pop-up if there is one) so a card's edge never cuts it off; near the bottom of the screen it opens above the box (Dec 2026).
- **The one line stays** (`address`, `Quote.siteAddress`): "12 Smith St, Brunswick VIC 3056". It is always made from the parts by `formatAddress()` (in `@grid/core`, `packages/core/src/address.ts`) whenever an address is saved, never typed on its own. Search, `addressKey` matching, PDFs, vCards and lists keep using it. Reports should count by `suburb` **and** `postcode` (or `state`): there's a Richmond in Victoria and one in NSW.
- **Requests** send an address as its parts (`{ street, suburb, state, postcode… }`) or as one line, which is split (`toAddress`, `parseAddress`). Empty clears an optional address. Responses send `address` (the line) and `addressParts`; quotes send `siteAddress` and `siteAddressParts`.
- **Splitting a typed address** (`parseAddress`) is made for how Australians write them: "12 Smith St, Brunswick VIC 3056", "12 Smith Street Brunswick Victoria 3056", "3056 VIC" at the end, units with commas. When it can't tell where the street ends (no comma and no street word like St or Rd), the suburb is left empty to fill in rather than guessed.
- **Google:** picking a suggestion asks Place Details for `addressComponents` too (same request as before), so the parts come straight from Google (`addressFromGoogle`).
- **The address box** (`AddressField`): its value is an address in parts. What's typed is split as you go, and once there's something in it the parts show underneath (Street; Suburb, State, Postcode) so a wrong suburb can be fixed before saving. Changing a part by hand drops the Google place id and location.
- **Fixing a site's address:** the site page has **Name & address** (the company that looks after the site, with "Edit buildings and levels"). The row says what's missing ("Needs suburb, postcode") so a badly split old address gets noticed. A house named after its address ("12 Smith St") is renamed with it unless a name is typed. Moving a site onto an address another of your sites already has is refused, naming that site, so one address never splits its jobs across two sites. Changes go in the audit log (from and to).
- **Capital first letters (decided Nov 2026, UI Tweaks):** the street, suburb and country are saved with a capital at the start of each word ("12 george st" → "12 George St") by `toAddress` (`capitalWords` in `packages/core/src/capitals.ts`), and the address box shows it as you leave it. Capitals already typed are kept ("McDonald", "NSW"). Client names, client business names, the contact person and the business's own name get the same (`docs/quotations-block.md` §1). Addresses and names already saved stay as they are until next edited.
- **Older addresses:** saved as one line before this, they're split when the server starts (`apps/web/src/lib/split-addresses.ts`, only rows with no parts yet, so it does nothing after the first start). Client imports (spreadsheets and vCards) split the one-line address the same way. vCards are written with the parts in their proper places.

### Moving a job to another floor (decided and built Dec 2026)

A job started on the wrong floor (or moved upstairs) used to lose its photos: changing Covers only changed which floors the job is on, and its photos, notes and sheets kept their old floor, so they dropped out of view unless that floor was ticked back on.

- **Job settings › Move to another floor…** (under Covers; the job's host with `projects.edit`, not while archived) opens `/jobs/<job>/move[/<building>[/<level>]]`:
  1. **Move from:** the job's floors, plus any floor it no longer covers that still has things on it, each saying what's there ("1 plan sheet, 2 photos, 1 note"). Skipped when there's only one.
  2. **Move to:** any floor on the same site, other buildings included (a building with no floors is picked as itself). Floors already on the job have a dot: moving onto one joins the two. Moving a job to a different site isn't part of this.
  3. **Drawing sheets:** one tick per sheet on that floor, all ticked to start with. Ticked sheets go with their pins, icons, checklists and markups (they live on the sheet). Unticked ones stay on the old floor (a Level 3 drawing is still a Level 3 drawing), with any photos pinned to them.
  4. **Move to Level 4** does it in one transaction and opens the job on the new floor.
- **One floor at a time.** The job's other floors aren't touched. The old floor comes off Covers, unless the job covers the whole building (then it stays). The new floor goes on, unless it's already covered.
- **Unticking a floor in Covers** that still has things on it asks before saving: **Move them to…** (the move screen, from that floor; other changes on the settings page aren't saved), **Leave them there**, or **Cancel**. Adding floors, or taking off empty ones, never asks.
- **Outside current areas:** a card on the job page, only while a floor the job no longer covers still has things on it, with **Move to…** for each. Opening that floor shows its photos, plans… as if it were a work area, with a note that it's off the job (the Photos & notes page too).
- **What moves:** photos and notes (every business's on the job), ticked plan sheets, gear still left there (the current custody row, with its place name; earlier moves and fault reports keep theirs), where people last were on the job and the site. Recently deleted things on that floor move too, so they come back in the right place. **What doesn't:** the Activity log, past custody and fault records, and a quote's floor (only used to start its job).
- **Activity:** "Moved to another floor: Level 3 to Level 4: 2 photos and 1 note", for every business on the job.
- **How it's built:** core Block hook **`jobAreaMove`** (`packages/core/src/block.ts`): `places(projectId)`, `count(projectId, place)`, optional `sheets(projectId, place)`, and `move(tx, { projectId, from, to, sheetIds, names })`. Photos, Plans, Assets and Sites answer it; `blocks/projects/move.ts` asks every Block (on or off: its rows are still there) and swaps the Covers (`coverChanges` in `blocks/projects/places.ts`, tested). Routes: `GET /api/projects/<job>/places`, `POST /api/projects/<job>/move-area`. No new permission and no database change.

