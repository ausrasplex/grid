# Navigation: sites, buildings, levels and projects

Status: **agreed.** The canvas shows it in the concept C style. Data, ownership and access rules behind it are in `stage-2-projects.md` §1; induction checks per level are in `inductions-credentials.md` §1.

## 1. Model

- **Site** is the top level of the app (a precinct, a shopping centre, a house). A site sets out its **buildings**.
- **Building** is either **multi-level** (it has an ordered list of levels, highest first) or **single-level** (no levels).
  - A single-level building can be converted to multi-level later; its existing work moves to "Ground".
  - Zones within a level stay optional and come later.
- **Project** belongs to one site and has a **Covers** list: the buildings and levels it works on.
  - **Whole building** includes levels added to that building later.
  - A single-level building is just ticked on or off.
  - Covers drives which projects appear on a level and the project's "Other work areas".
- Plans, tasks, RFIs, variations and permissions still belong to the **project**, which is where the contract chain lives. Location is how people navigate; the project is what owns the data.

## 2. Breadcrumbs

The trail is `Site ▾ › Building ▾ › Level ▾ › Project ▾`. Every crumb is a picker:

| Crumb | Tapping it lists | Notes |
|---|---|---|
| Site | Other sites (search box, recent first, link to archived) | Switching site returns to where you last were on that site. |
| Building | Other buildings on the site, with level count and active projects | Switching building keeps the same level when it exists; otherwise the level crumb shows "Choose level". |
| Level | The levels of this building, highest first, with active-project count and an induction flag | A dot marks levels the current project covers. |
| Project | Projects on this level (with builder and "You're on it"), plus **All projects here** | Replaces the earlier project filter chips. Link to archived projects on the level. |

The pickers are a drop-down on desktop and tablet, and a bottom sheet on phone.

Hiding rules:
- The Building crumb hides when the site has one building.
- The Level crumb hides when the building is single-level.
- The Project crumb appears once a project is picked. A project is picked automatically when it is the only one on the level.

So a house reads `12 Smith St ▾ › Switchboard Upgrade ▾`.

### Phone width

- When all four crumbs show, the **Site crumb shrinks to a building icon**. It still opens the site picker, and its label is the site name for screen readers.
- If the trail is still wider than the screen, it **scrolls sideways**:
  - no visible scroll bar, with a fade on the left edge;
  - full names are kept, not truncated;
  - a trail that fits is **left-aligned**.
- The site QR button moves out of the header to sit beside the page title, to give the crumbs room.

### Short trails on other pages

Pages that sit under a site but aren't a place on it get a short trail above the title, built with `Crumbs` from `@grid/ui` (decided Nov 2026): **Buildings & levels** shows **Sites › Riverside Precinct › Buildings & levels**, each part but the last a link back. The Settings trail below uses the same component. (The site › building › level › job trail with pickers is `LocationBar`.)

### Settings pages

Every page reached from Settings has a short trail above its title: **Settings › Clients** (decided Nov 2026). "Settings" goes back to the Settings page. The pages are every `settings.user` and `settings.company` menu item of the Blocks that are on, Sign-in & devices, the server pages (Email, Backups, Storage, Maps, Accounts & devices) and Switch business (`settingsPages` in `AppShell.tsx`). Unlike the Settings page's list, nothing is left out for being hidden right now (team-only while solo, a permission, server admin only), so a page always has its trail however you got there. A Block's settings page gets the trail by adding its menu item; deeper pages (a role, a member, Wallet › Share links) show the page they belong to as a link back to it (fixed Dec 2026: it was plain text), and don't add a back link of their own. Built in `ShellNav` (`SettingsCrumbs`), separate from the site trail above.

## 3. Other work areas

Shown once a project is selected and it covers more than one area.

- It lists every building and level in the project's Covers, grouped by building. Each area shows a task count, a "New rev" flag and an induction flag, and the current area is marked.
- Jumping to an area **keeps the project selected**. Jumping through the Level crumb instead shows everything on that floor.
- Placement: a chip row under the title on phone, and a panel in the side column on tablet and desktop.

## 4. Sites list

- Tabs: **Active · Mine · Archived**, with search by address, customer or site name. Most recently opened first. The tab and search are kept in the address (`/sites?tab=archived&q=smith`), so Back from a site or job comes back to the same tab and search (decided Dec 2026).
- **Set out like the Jobs table (Dec 2026).** Search with the Filters icon button on its right, saved filters and chips for what's filtered, and the same Filters dialog (Save as an icon beside the close button, each filter a drop-down): **Saved filters**, **Show** (Active · Mine (teams only) · Archived (once there is one) · All, each with its count), **Sites that are** (All · Managed · Homes, when there's more than one to pick), then **Suburb**, **Client** (anyone this business has had a job for there, and No client), **Last job** (when this business last started or finished a job there: Last 3 months, 3 to 12 months ago, Over a year ago; for follow-ups like a smoke alarm or RCD check), **Site notes** (Has site notes, No notes) and **Buildings & levels** (Set out: more than one building or any levels; Not set out), and **Sort by** (Recent, A to Z, Most jobs). Cards on a phone; from tablet up a table (Site, Address, Active jobs, Jobs, Buildings, Last opened) sorted by tapping a heading. The page asks `GET /api/sites/list?q=` for every site matching the search (all tabs) with its filter groups; Suburb, Site notes and Buildings & levels come from the sites Block (`blocks/sites/list-page.ts`), and other Blocks add groups through the core **`siteFilters`** hook (Jobs answers with Client and Last job). Search still runs on the server (it knows each site's clients); the tabs, groups and sorting are worked out in the page so each choice shows its count. Filters live in the web address, are remembered on this device and can be saved by name, all as on Jobs: see "The Jobs table" in `docs/stage-2-projects.md`.
- **Sites archive automatically** when their last project closes.
- Starting a new job at an archived address **reactivates** the site, with its history ("Earlier jobs at this address"). It does not create a duplicate.
- **Earlier jobs live on the site page, never inside a project.**
  - The site page (for a house, reached through Project crumb › All projects here, or from the Sites list) shows current jobs, **Earlier jobs at this address** (archived, read-only, with photos and certificates), and **Site notes**.
  - Site notes are access and hazard info kept with the address, so every job there sees them. They are **separate notes, each with a title** (decided Nov 2026): "Security office", "Lockbox", "Parking", "Hazards"…, with the details under it and who changed it last. Common titles are suggested while typing; any title is fine. Anyone with `sites.notes.edit` can add, change, delete and move notes up or down (the order is the same for everyone). With two or more notes there is a search box, with **Add** beside it in the same row: it finds notes whose title or details contain every word typed, on the device (no server search), and hides the move arrows while searching.
  - A project view only ever shows that project's own work, because older jobs may not be relevant to it.
- Domestic companies therefore see a short list of current jobs, and each job opens straight to its work because the Building and Level crumbs are hidden.

## 5. Main menus

**Phone (bottom bar):** Home · Sites · **Scan** · My work · More.
- **The action button is always dead centre (decided Nov 2026).** The bar is five equal slots: two items, the action button, two items. The sides fill in menu order (Home, then the primary, main and other items). With more than four items the last slot is **More** holding the rest; with fewer, the spare slots stay empty so the button doesn't move.
- **Active item:** a yellow bar across the top of its slot, with its icon and label in yellow. Other items are grey.
- **Scan:** a raised yellow button in the middle, above the bar, so it's easy to hit with a thumb or glove. It opens the one scanner (§7a).
- **Projects:** there's no Projects tab. Projects are reached through Sites (Site › Building › Level › Project) and Jump to search, and screens inside a project highlight **Sites**.
- **One active item (decided Dec 2026):** only one menu item is ever highlighted. An item whose own address matches the page wins (the longest match), so a job highlights **Jobs** once the Jobs menu item is there; `activeFor` (Sites' `/jobs`) only counts when no item owns the page. On phones, where Jobs sits under More, a job highlights **More**. Built in `activeItemId` in `ShellNav`.
- **Badges:** a small yellow dot on My work when something is waiting.

**Tablet (left rail):** Home · Sites · My work · More, with a yellow Scan button under them and your avatar at the bottom.

**Desktop (sidebar):**
- **Items:** Home · Sites · My work · Quotes, then a thin line and every other item (Assets, Documents, Inductions, Templates, Settings…). My work shows a count badge.
- **No More on desktop (decided Nov 2026):** there's room, so every menu item shows; the sidebar scrolls if a business has a lot of Blocks. More stays on phone and tablet.
- **Footer:** your avatar and role sit at the bottom.
- **Top of the page:** the page title, and the Jump to search (with Scan) and notifications on the right. There's no separate shaded header bar.

Blocks still add menu items through their manifest slots. On phone and tablet, anything beyond the main items goes under **More**.

**The Settings page (decided Dec 2026):**
- **Search settings** at the top finds an option on the device as you type: every word typed must be in its name, its heading, its card's title or its search words (`keywords` on the menu item, e.g. "GST" for Tax & currency, "logo" for Branding). Enter opens it when only one is left; Esc clears it.
- **The business's options sit under headings**, in this order: Company, Clients & quotes, Finance, Jobs, Materials & assets, then Other for an item with no `group`. A Block sets `group` (one of `SETTINGS_GROUPS` in `@grid/core`) and `keywords` on its `settings.company` menu item. Inside a heading, and in the You and Server cards, options are A to Z.
- **No descriptions on the options:** each page explains itself. The Server options' old descriptions are their search words now.

**Pinned settings pages (decided Nov 2026):** every row on the Settings page has a pin button. A pinned page joins the menu just above Settings: in the desktop sidebar under the line, and in **More** on phones and tablets. Pins belong to the person (`User.settings.pinned`, menu ids in the order pinned), so they follow them to every device, and a pin only shows while its page is still on their Settings page (permission, business, server admin).

### 5a. The centre button changes with context

The raised yellow button (phone bar centre, tablet rail, desktop top bar) is a shortcut whose job depends on who you are and where you are:

| Situation | Button | Tap does |
|---|---|---|
| **Sole trader** (one active member, no pending invites; the same check that hides team features) | **Take a photo** (camera icon) | Opens the camera straight away. The photo goes to the job you're on; from Home or another page, it goes to the job you last used, with a one-tap "Change job" before saving. |
| **Team member, not checked in to a site** | **Scan** | Opens the one scanner (§7a), mostly to scan a site QR and check in. |
| **Team member, checked in to a site** (by scanning its QR) | **Actions** (the button shows a + and a small up-chevron) | Opens a menu above the button: **Scan**, **Photo**, then any items Blocks add (e.g. Note, Report a fault). Photo saves to that site's project and level. |

- **The scanner never disappears.** A solo trader still scans asset tags and product barcodes from the scan button in every search bar (§7a).
- **Blocks fill the Actions menu** through a new menu slot, `shell.quick`, ordered by `order` and filtered by permission like any other slot. Scan is always first, then Photo.
- **Photo needs the Photos block** (built in 2b-lite). Until it's on, a sole trader's button stays as Scan. *Provisional: this fallback may change later.*
- **Built so far:** Scan and Take a photo (`AppShell.tsx` `centreButton()`). The Actions menu comes with check-in (phase 7, `attendance` Block): checking in by tapping **Check in** on a job counts the same as scanning the site QR (decided Nov 2026, `roadmap.md` "Phase 7: check-in, Who's where and leave").
- **Checking out** (leaving the site, or the check-in expiring at the end of the day) turns the button back into Scan.
- The button's label under it changes too (Photo / Scan / Actions), so it's never a mystery icon.

## 6. Jump to search

One search that understands numbers. It is part of navigation, not a separate search page.

**Other Blocks' results (decided and built Dec 2026):** a Block can add its own group to Jump to with the core `jumpSearch` hook (`{ title, search(ctx, text) }`, a handful of `JumpResult`s: icon, title, meta, link). They show under the Block's heading after jobs and sites, only once something's typed and only for Blocks the business has on. Standards is the first: clauses, Standards Notes and pages of unlocked PDFs (`docs/standards-block.md` "Search").

**Where it lives**
- **Phone:** a search icon in the header on every screen, and a search bar at the top of Home and Sites.
- **Tablet and desktop:** a search box in the top bar, opened from anywhere with **Ctrl/⌘ + K**.

**What it matches**
- **Project and job numbers, including other companies' references.**
  - A project stores a reference per company in the contract chain: the builder's project number, each subcontractor's job number, PO numbers.
  - Each person searches by the number *they* know. A company's own reference is only visible to that company.
- **Quote numbers** (Q-1042):
  - an accepted quote opens the project it created or joined, with a link back to the quote;
  - a pending quote opens the quote itself.
- **Sites, addresses and clients.** Partial words work, so "smith bruns" finds 12 Smith St, Brunswick.
- **Items inside projects:** RFI-012, VAR-007 and sheet numbers like E-502. Each result says which project it belongs to.

**Results**
- Grouped as Projects, Quotes, Sites, then Sheets / RFIs / Variations. Each shows its breadcrumb trail so similar names can be told apart.
- An **exact number match is always first**, and Enter jumps straight to it.
- With nothing typed, it shows **recent and pinned** projects.
- Results are filtered by permission: you only see what you could open anyway.
- **Offline**, it searches what's synced on the device and says so ("Showing results on this device").
- If you're signed into **more than one server** (your employer's plus a builder's hosted projects), it searches all of them. Each result is labelled with its company or server.

**Where a result lands**
- The project opens with all crumbs filled in.
- A project covering several levels lands on **the level you last used on that project**, otherwise a short project overview listing its work areas.
- A sheet, RFI or variation opens that item, with the crumbs set to its project and level.

## 7. Quick routes: QR codes and short links

Every project, quote, site and sheet gets a **route code**: random, unguessable and unique across every server, using the same generator and server prefix as asset tags. See `deployment-modes.md` §1–2 and §5.

- **Links and QR codes use the code, never a job number.** Job numbers repeat across companies; numbers are for *typing* into Jump to search.
- **Where they appear:** the site QR, a small QR on printed plan sheets (opens that sheet at its current revision), a QR on quote PDFs (opens the quote or its project), and "Copy link" on any project, sheet or quote.
- **A link only routes, it never grants access.**
  - Not signed in → sign in on the server that owns it.
  - Not signed in, and the thing has a public page → that page instead (a worker's own tool tag: "This belongs to…", `publicRouteTargets` in the Block manifest, docs/worker-assets-block.md).
  - No access → the **request access** screen, the same flow as scanning the site QR.
- **Phone app:**
  - The app registers the link address, so scanning a QR or tapping a link opens the app, not the browser.
  - It checks the code against data already on the device **first**, so it works offline, or when a company's server is down, for anything already synced.
- How codes resolve across hosted, self-hosted and linked servers is covered in `deployment-modes.md` §5.

## 7a. One scanner for everything

Every search bar (Jump to, Documents, a manufacturer page, Assets) has a **scan button**: a viewfinder icon with a barcode line, used the same way everywhere. The camera icon is kept for taking photos only. All scan buttons open the **same scanner**, which works out what it's looking at:

| It reads | It opens |
|---|---|
| An app QR code (route code: site, project, sheet, quote) | That item, via the quick-route rules in §7 (sign in or request access if needed) |
| An asset tag | The asset screen, with its Actions (Check out / Return, Fault, Lost) |
| A product barcode or a printed model number | The product model page (see `documents-block.md`, Scan the product) |
| Anything else | "Not recognised", with **Type it instead** |

- The screen it was opened from can narrow it. From Documents it looks for products first; from Assets, for tags first.
- Recognition runs on the phone, so scanning works offline for anything synced.

## 8. Build notes

- **Built in 2a:** `blocks/projects/ui/LocationBar.tsx` (crumbs and pickers; drop-downs are portalled so the scroll fade can't clip them), the site/building/level pages and the job page with Work areas chips (`blocks/projects/ui/index.tsx`), Jump to (`JumpTo.tsx`), and Home's "On site now" card.
- **"Choose building / Choose level"** crumbs only show once you're on a job or deeper, not on the site page itself.
- **Site crumb as an icon** applies to phones only; from 640px the name shows.

- **Centre button (§5a):** AppShell works out the mode on the server (solo check, Photos block on, current site check-in) and passes `centre: { mode: "photo" | "scan" | "actions", items }` to ShellNav. The phone bar, tablet rail and desktop top bar all render from that one value.

- **Breadcrumb scroll position:** when the location or project changes, scroll the current (last) crumb into view: `scrollIntoView({ inline: "end", block: "nearest" })` on the crumb row, run after render.
  - Don't rely on the `direction: rtl` CSS trick the mockup uses. It only positions the row on first load.
  - Keep a short trail left-aligned. The mockup does this with the row as a flex container and the inner trail `margin-right: auto` (`flex-shrink: 0`).
- **Choosing the Site crumb style:** decide between icon and full label from the number of visible crumbs (icon when there are 4). If needed, measure the real width with a ResizeObserver so long names on narrow phones also get the icon.
- **Remembering where you were:** store the last location per site per user, on the server so it follows the user across devices, with an offline cache. Use it when switching sites.
- **Pickers:** use one component, a Popover on wide screens and a Sheet on phone, with the same item list (label, meta, current check, coverage dot, warning chip). Lists longer than about 8 items get a search box.
- **Page addresses (decided Nov 2026):** short and plain, the screen's word first, then the page. Every Block's pages live at `/<address>/...`; the address is the Block's id unless it sets `address` (the screens' word when the code word differs). Deep links and the back button behave predictably.
  - `/sites` (Sites list), `/sites/<site>/structure`, `/sites/<site>/notes[/<job>]`, `/sites/<site>/settings`
  - `/jobs/<job>`, `/jobs/<job>/area/<building>[/<level>]`, `/jobs/<job>/settings`, `/jobs/new`, `/jobs/search`
  - `/sites/<site>[/<building>[/<level>]]` (site, building and level pages). The jobs Block draws these at `/jobs/site/...`; a rewrite in `next.config.ts` shows them at `/sites/...` (`/sites/new`, `/sites/<site>/structure`, `/notes` and `/settings` stay with the Sites Block).
  - `/plans/job/<job>`, `/plans/sheet/<sheet>`, `/photos/capture`, `/quotes/<quote>`
  - `/business/store`, `/business/members` (the companies Block; screens say "business")
  - The app's own pages (`/settings`, `/scan`, `/sign-in`, `/go`, `/q`, `/verify`, `/p`, `/api`…) can't be taken by a Block: `RESERVED_ADDRESSES` in `packages/core/src/registry.ts`, checked when the app starts and by `pnpm test`.
  - Until Nov 2026 Block pages were at `/b/<block id>/...`. Those links still work: `next.config.ts` redirects them (`/b/projects/...` → `/jobs/...`, `/b/companies/...` → `/business/...`).
  - The earlier idea of addresses that mirror the whole trail (`/sites/:site/b/:building/l/:level/p/:project/...`) was dropped: the breadcrumbs come from the job or location itself, so the address doesn't need to carry them.
- **Accessibility:** crumbs are buttons with `aria-haspopup`. The trail is a `nav` labelled "Location". The icon-only site crumb has an `aria-label` naming the site.
- **Search:** use Postgres full-text search (`tsvector`) for names and addresses, plus `pg_trgm` trigram indexes for partial numbers and typos. No separate search server.
  - A small `search_index` table, fed by blocks through a `searchProvider` in their manifest, gives Projects, Quotes, Sheets, RFIs and so on one ranked query.
  - Permissions are applied in the query, not after it.
  - Exact matches on number fields get a ranking boost.
- **Offline search:** the mobile app keeps a compact local index (SQLite FTS) of synced records, updated by the sync engine.
- **Project references:** a `ProjectReference` table (projectId, companyId, label, value), unique per company. It is shown and searched only for that company.
- **Route codes:**
  - one `RouteCode` table (code, type, targetId, createdAt, revokedAt), sharing the code generator and server prefix with asset tags;
  - codes are created when a project, quote, site or sheet is created;
  - revoking a code stops its printed QR without deleting the record.
- **One handler:** `/go/:code` on every server resolves the code. It then sends the user to sign in, request access or the target page.
- **Last level per project:** stored per user, alongside the last location per site.

