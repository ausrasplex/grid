# Adding a block

Example: the **Projects** block (stage 2).

## 1. Create the package

```
blocks/projects/
  package.json      name "@grid/block-projects", depends on core, db, ui, block-companies
  block.ts
  schema.prisma
  service.ts
  routes.ts
  validation.ts
  index.ts          public API for blocks that depend on projects
  ui/index.tsx      pages
```

## 2. Write the manifest

```ts
// blocks/projects/block.ts
import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "projects",
  name: "Projects",
  version: "1.0.0",
  description: "Sites, contract chains and locations.",
  // Sites & Jobs is part of the core, so it can't be switched off.
  // Optional Blocks (Quotes, Assets…) leave this out.
  required: true,
  dependsOn: ["companies"],
  permissions: [
    { key: "projects.view", label: "View projects" },
    { key: "projects.create", label: "Create projects" },
    { key: "projects.companies.invite", label: "Invite companies to a project" },
  ],
  grants: {
    FOREMAN: ["projects.view", "projects.companies.invite"],
    EMPLOYEE: ["projects.view"],
    VIEWER: ["projects.view"],
  },
  menus: [
    // prominence: "primary" = phone bar + tablet rail + desktop sidebar (the phone bar fits two),
    // "main" = desktop sidebar top list, omitted = under More (docs/navigation.md §5)
    { id: "sites.list", slot: "sidebar.main", label: "Sites", icon: "building", href: "/sites", permission: "projects.view", order: 10, prominence: "primary" },
    { id: "projects.mywork", slot: "home.shortcuts", label: "My work", href: "/jobs/my-work", permission: "projects.view" },
  ],
  routes: async () => (await import("./routes")).routes,
  emits: ["projects.created", "projects.company.invited"],
  on: {
    // react to another block without importing it
    "companies.member.removed": async (e) => { /* revoke project access */ },
  },
});
```

## 3. Add its tables

Write `blocks/projects/schema.prisma`. If a model relates to a model in
another block (e.g. `Project` → `Company`), Prisma needs the back-relation
on both sides, so also add one line to that block's schema under its
"Back-relations" comment.

## 4. Register it in the app

- `apps/web/package.json`: add `"@grid/block-projects": "workspace:*"`
- `apps/web/next.config.ts`: add it to `transpilePackages`
- `apps/web/src/blocks.ts`: import the manifest, add it to `definitions`, and add its page loader to `modulePages`
- `blocks/companies/presets.ts`: already lists `projects` for every trade, so new companies get it on

## 5. Build its pages mobile-first

- Compose pages from `@grid/ui` blocks (`PageHeader`, `Section`, `List`, `ListRow`, `FormActions`, `Field`, `SelectField`) instead of custom layout. They already handle phone, tablet and desktop.
- Use theme tokens (`bg-card`, `text-muted-foreground`, `bg-primary`…), never hardcoded colours, so concept C and the optional light theme both work (`docs/visual-style.md`). Wrap plan drawings, PDF pages and other "paper" in `class="paper"` to keep them light.
- Any area that scrolls on its own (long lists in a card, sideways chip rows) goes in `<Scroller>` (or `axis="x"`), so phones and tablets get the edge fade instead of a scrollbar.
- Design for the phone first, then add `sm:` / `md:` classes to spread out on bigger screens. Never the other way round.
- Keep every tap target at least `h-touch` (44px). Use `size="lg"` for a form's submit button.
- Put counts in `PageHeader`'s `meta` (e.g. "12 members · 2 invited") rather than a separate heading, and the page's main action in `actions` as an `ActionButton`.
- On phones, lists use `TapRow` (one line each) and open a bottom `Sheet` for actions; show inline actions with `ListRow` from `sm:` up.
- Use a bottom `Sheet` for quick forms (like "Invite"), and a full page for long ones (like the role editor).
- Need a new menu icon? Add it to `packages/ui/src/icons.tsx`.
- Tailwind already scans the whole `blocks/` folder, so new classes just work.

## 6. Migrate and run

```bash
pnpm install
pnpm db:migrate     # name the migration e.g. "add-projects"
pnpm dev
```

Existing companies' built-in roles pick up the new permissions on the
next server start. Existing companies switch the block on under
Settings → Blocks (or write a one-off script to enable it for all).

## Putting content on another Block's page (panels)

A core page can show content from optional Blocks without importing them. The job page asks for the `job.area` panels:

```ts
// blocks/photos/ui/index.tsx
export const panels: BlockPanels = {
  "job.area": async (props) => {
    const { ctx, job, area, areas } = props as typeof props & JobAreaPanelProps;
    // ...render this Block's part of the job page
  },
};
```

For something about the whole job rather than one area (the Checklist), use **`job.top`** instead: it shows at the top of the job page, above the work areas, with `JobTopPanelProps` (`job: { id, name, status, archived }`).

`job.area` panels should be small **link cards** (an icon, the name, a count, at most a short list or one strip of pictures; start them with `CardLink` from `@grid/ui`, which keeps the description to one line with a wide gap from the title, inside `<section className="overflow-hidden rounded-xl bg-card">`: no outline, like every card (`docs/visual-style.md`)) that open the Block's own page for the job, like Plans, Photos & notes, Documents and Handover; never a long list on the job page itself. Money for the whole job (the Quote card, then Invoices) goes in **`job.money`** (`JobMoneyPanelProps`, the same as `job.top`), which shows after the link cards. With nothing on the job yet, a `job.area` card returns null and the Block offers a chip through **`job.addmore`** (`JobAddMorePanelProps`, an `AddMoreChip` from `@grid/ui`) for the Add more card. A quick button under the job header goes in **`job.quick`** (`JobQuickPanelProps`, a `QuickTile`). A Block holding things that should be done before a job finishes adds a **`jobLeftovers`** hook (`list` and `tidy`, see "Finishing with things left" in `docs/stage-2-projects.md`). Full-width buttons for the whole job (Attach a quote PDF) go in **`job.actions`** (`JobActionsPanelProps`), just above Finish job: use `buttonVariants({ variant: "outline", size: "lg" })` and `w-full` so they match it. Scheduling's visits use **`job.visits`** (`JobVisitsPanelProps`), right under the Details. A card on **Job settings** (Quotes' materials markup) goes in **`job.settings`** (`JobSettingsPanelProps`), under the job's details.

Register the loader in `apps/web/src/blocks.tsx` (`blockPanels`). Panels only render when the Block is on for the company. The props each slot passes are typed by the Block that owns the page (e.g. `JobAreaPanelProps` from `@grid/block-projects`).

## When a business is deleted

A deleted business can be restored until the storage clean-up removes it for good (`roadmap.md`, "Deleting a business"). If your Block stores anything with a `companyId`, add both to its `cleanup` hook (see `blocks/photos/purge.ts`):

- `companyUsage(companyId)` returns counts for the Delete box (`[{ count, one: "photo", many: "photos" }]`). Leave it out if a count means nothing to the Owner (branding, signing links).
- `purgeCompany(companyId)` deletes your rows for that business. Files are removed by the clean-up afterwards, so don't delete them. Never remove what another business still uses: hand a shared job or site to the business still on it. Dependent Blocks run first (reverse dependency order).

## Files

Upload with `POST /api/files`, then attach the file to your record with `attachFile(tx, fileId, { companyId, userId, blockId })` in the same transaction. Declare who may download it:

```ts
fileAccess: async () => (await import("./service")).canReadMyFile, // (ctx, fileId) => Promise<boolean>
```

## Background work on a schedule

A block job can also run on a timetable: add `schedule` (a cron line in the server's time zone) to it in `jobs`, e.g. `"credentials.remind": { handler, schedule: "0 7 * * *" }` for 7 am daily. It still runs when queued with `app().jobs.send()`.

## Widgets on Home

Home is made of widgets each person picks and arranges (`docs/home-widgets.md`). To offer one:

1. List it in the manifest's `homeWidgets` (types from `@grid/core`):

   ```ts
   homeWidgets: [
     {
       id: "quotes.quotesOut",          // "<block>.<name>", never renamed once shipped
       name: "Quotes out",
       description: "One line for the Add sheet.",
       icon: "dollar",
       permission: "quotes.view",       // not shown, and never worked out, without it
       sizes: ["normal"],               // "normal" and/or "wide" (spans two columns from tablet up)
       defaultSize: "normal",
       // allowsMultipleCopies: true,    // each copy with its own settings
       // settings: [dateRangeSetting, topListLimitSetting],   // per copy, checked by core
       // companySettings: [{ key: "weeklyEarningsGoal", label: "Weekly goal", type: "money", minimum: 0, defaultValue: null }],
       // titleFor: (settings) => `Top suburbs · ${...}`,
       // defaultOrder: 70,              // in Grid's built-in Home, lowest first; leave out to only offer it
     },
   ],
   ```

2. Draw it in the Block's `ui/index.tsx`, keyed by the same id:

   ```tsx
   export const homeWidgets: BlockHomeWidgets = {
     "quotes.quotesOut": async ({ ctx, look, title, settings, companySettings, size }) => <NumberWidget look={look} colour={2}>…</NumberWidget>,
   };
   ```

   Lists go in `<WidgetCard look title subtitle href empty>`; one big number goes in `<NumberWidget look colour>` with a `<HomeTile>` inside. Both come from `@grid/ui` and draw the Grid and Soft looks. A widget always draws something: pass `empty="No visits today."` rather than returning null, because the person chose to put it there. Widgets run straight away, so they can't use hooks.

3. Add the Block to `blockHomeWidgets` in `apps/web/src/blocks.tsx`.

Core checks the Block is on, the Owner hasn't switched the widget off and the person has its permission before it's drawn. One widget failing shows "Couldn't load this widget" and the rest of Home still works.

## Rows in "Needs attention"

Put `<AttentionRow title badge tone description href />`s (from `@grid/ui`) in the `home.attention` panel slot. Home's Needs attention widget gathers every Block's rows. Return null when there's nothing to say. These panels are run straight away (`resolvePanels`), so they can't use hooks.

## A shortcut on Home

A menu item in the `home.shortcuts` slot shows in the Shortcuts widget.

## A second status on jobs

To say something about each active job after "Active" ("Active • Scheduled", "To be booked"), add `jobSecondStatus` to the manifest: `async () => (ctx, projectIds) => Record<jobId, JobSecondStatus>` (`{ key, label, hint, tone }` from `@grid/core`). It's asked once for a whole list. Jobs show it on the job page, the Jobs table (with a filter by `key`) and every job list (`JobRows`). The job's own status never changes. Scheduling is the one that uses it.

## A section on a client's page

`/clients/<id>` shows a client's details, then the panels in the `client.page` slot (props `ClientPagePanelProps` from `@grid/block-clients`: `clientId`, `clientName`). Projects shows their active and recent finished jobs; Quotes shows their open quotes. Return null when you have nothing with that client.

## Things filed to a floor

If your Block stores a `buildingId` or `levelId` (a photo, a sheet, an inspection), say how many things are on a building or level, so only one never used can be deleted (a used one is archived; `docs/stage-2-projects.md` "Archiving and deleting buildings and levels"). Count every business and include Recently deleted. A query with `levelId: null` is the whole building. With `activeJobsOnly` (Archive asking) answer nothing unless you're the projects Block:

```ts
placeUsage: async () => (await import("./service")).placeUsage, // ({ buildingId, levelId, activeJobsOnly }) => Promise<{ count, one, many }[]>
```

And say how to move them when a job moves to another floor (`docs/stage-2-projects.md` "Moving a job to another floor"): the places you have things on a job, what's at one, and moving them inside the projects block's transaction. Move every business's rows on the job, Recently deleted included:

```ts
jobAreaMove: async () => (await import("./move")).jobAreaMove, // { places, count, sheets?, move(tx, input) }
```

## Errors

Throw `badRequest`, `forbidden`, `notFound` or `conflict` from `@grid/core`. The app checks them with `isHttpError()`, not `instanceof`, because the bundler can load a second copy of the core module for a Block.
