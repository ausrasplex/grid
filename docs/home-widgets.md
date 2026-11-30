# Home widgets

Status: agreed Nov 2026. **Part 1 built** (see "What part 1 built"); edit mode, Settings › Widgets, This week and Earnings still to come. The planning record is the Grid project's `blocks/home-widgets-plan.md`; this doc is the one to keep up to date.

Home is made of **widgets** each person picks, arranges and sizes. Every Block can offer widgets. The greeting, the date and **New job** stay fixed at the top; everything under them is a widget.

## Principles

- Lean: Home shows only what the person picked.
- Works the same with a finger, a mouse or a keyboard (no long-press-only actions, same as Scheduling).
- Saved in the database, so a Home follows the person between devices.
- No widget may need extra data entry (the Analytics rule).

## One layout for both looks

- The Grid and Soft looks share one layout. Switching look changes how widgets are drawn, not which ones show or their order. Every widget draws in both looks.
- Phones: one column. Tablets: two. Computers: three. **Wide** widgets span two columns from tablet up; phones show everything full width.

## Widget types and copies

- A **widget type** is what a Block offers ("Top suburbs"). A **placed widget** is one copy of it on someone's Home, with its own settings.
- A type with `allowsMultipleCopies` can go on Home more than once ("Top suburbs · This month" and "Top suburbs · This financial year"). Types where a second copy would only repeat the first don't allow it (Today, Needs attention).
- Each copy's title comes from its settings (`titleFor`), and the person can rename it (`customTitle`).
- A copy's settings belong only to that copy: Home's Top: N doesn't change the Analytics dashboard, and the other way round.

## Whose Home

- Each person has a Home **per business** (someone in two businesses has two).
- No layout of their own: the business's **default Home** (set by the Owner). None of that either: **Grid's built-in Home**.
- The built-in Home is every widget with a `defaultOrder` that the person can see, in that order. Today:

| # | Widget | id | Size |
|---|---|---|---|
| 10 | Overview | `projects.overview` | Wide |
| 20 | On site now | `projects.onSiteNow` | Normal |
| 30 | Today | `scheduling.today` | Normal |
| 40 | Needs attention | `home.needsAttention` | Normal |
| 50 | This week *(to come)* | `scheduling.thisWeek` | Wide |
| 60 | Active jobs | `projects.activeJobs` | Normal |
| 70 | This week's earnings *(to come)* | `quotes.earnings` | Normal |
| 80 | Shortcuts | `home.shortcuts` | Normal |

- Offered in Add widget but not on the built-in Home: **Active jobs (number)** `projects.activeJobsNumber`, **Quotes out** `quotes.quotesOut`, **Wallet** `credentials.wallet`, **Tickets running out** `credentials.expiring`, **Tools and gear** `assets.attention`, and every Analytics tile when that Block comes.
- Ruled out: a "Business performance" widget with labour costs and gross profit (labour costs need time or wage entry).

## Who sees what

Before a widget is drawn, core checks:

1. its Block is on for the business;
2. the Owner hasn't switched it off for everyone (Settings › Widgets);
3. the person has its `permission` (e.g. Earnings needs `quotes.earnings.view`; the Owner always has every permission, other roles get it through `grants` or the Owner's role settings);
4. its `teamOnly` / `soloOnly` rules;
5. single-copy widgets appear once.

A widget failing any check isn't loaded and its data is never worked out: it's checked on the server, not hidden in the browser. A widget switched off, or whose Block is off, stays in saved layouts, so it comes back to the same spot with the same settings.

## How a Block offers a widget

Two parts, like everything else in a Block (step by step in `ADDING_A_BLOCK.md`, "Widgets on Home"):

1. **Manifest:** `homeWidgets: HomeWidgetDef[]` in `defineBlock` (`packages/core/src/home-widgets.ts`): `id` ("<block>.<name>", never renamed once shipped), `name`, `description`, `icon`, `permission`, `allowsMultipleCopies`, `sizes`, `defaultSize`, `settings`, `companySettings`, `titleFor`, `defaultOrder`, `teamOnly`, `soloOnly`. The manifest is always loaded, so the Add sheet can show widgets of Blocks that are off (locked) and Settings › Widgets can draw every switch and setting without loading the Block. The registry checks ids, permissions, sizes and setting defaults when Grid starts.
2. **Drawing:** the Block's `ui/index.tsx` exports `homeWidgets: BlockHomeWidgets`, keyed by the same ids, and the Block goes in `blockHomeWidgets` in `apps/web/src/blocks.tsx`. A widget gets `ctx`, its `title`, checked `settings` and `companySettings`, `size`, `look`, `widgetKeysOnHome` (so Overview can leave out On site now when that widget is on Home too) and `panels(slot)` (Needs attention gathers `home.attention` with it).

- Settings are checked by core (`cleanWidgetSettings`): unknown keys dropped, anything not allowed swapped for the default. Shared definitions live in core so every widget offers the same choices: `dateRangeSetting` (This week / month / quarter / financial year) and `topListLimitSetting` (3 / 5 / 10, default 3).
- A widget always draws something. With nothing to show it says so (`<WidgetCard empty="No visits today.">`), because the person chose to put it there.
- One widget failing shows "Couldn't load this widget" and goes in the log; the rest of Home still works.
- `@grid/ui` has `WidgetCard` (a list widget's card in either look) and `NumberWidget` (one big number, taking one of the Soft look's three tile colours).

## What became of the old Home pieces

- `home.top` panels (Today, tickets running out, gear) became the widgets `scheduling.today`, `credentials.expiring` and `assets.attention`. The slot is gone.
- `home.tiles` panels (the Soft hero card's numbered tiles) became number widgets. The slot is gone.
- The Soft look's navy hero card became **Overview** (`projects.overview`), drawn as the hero card in the Soft look and a plain card in the Grid look. Its tiles are their own widgets now.
- `home.attention` stays: it feeds the **Needs attention** widget (`home.needsAttention`).
- The `home.widgets` menu slot was renamed **`home.shortcuts`**; it feeds the **Shortcuts** widget (`home.shortcuts`).

## The `home` Block (core)

Keeps the layouts and offers Needs attention and Shortcuts. Tables (`blocks/home/schema.prisma`):

- `HomeWidgetPlacement`: one row per placed widget per person per business: `id`, `userId`, `companyId`, `widgetKey`, `customTitle`, `position`, `size`, `widgetSettings`. Keyed by `id`, so one widget can be placed many times.
- `CompanyHomeDefaultPlacement`: the business's default Home, same shape plus `updatedByUserId`.
- `CompanyHomeWidgetSetting`: per business per widget: `isEnabled` (the Owner's switch) and `companyWidgetSettings` (e.g. `weeklyEarningsGoal`).

`homeLayout(ctx)` (`blocks/home/service.ts`) picks the person's own layout, else the business default, else the built-in Home, and `widgetsToDraw` (`blocks/home/layout.ts`, tested) applies the checks above. API: `GET /api/home/layout`. Deleting a business removes its rows (`purgeCompany`).

## Still to build

1. **Edit mode** — "Edit Home" at the bottom of Home; each widget gets a drag handle, a "–" and a ⋯ menu (Settings, Move up, Move down, Size, Duplicate, Remove). **+ Add widget** opens a sheet grouped by Block, with "On Home" / "On Home ×2", locked widgets ("Install Quoting to unlock"), and hides what the Owner switched off or the person can't see. Remove has no confirm, just Undo. Drag on tablet and computer; handle or Move up/down on phones. **Reset to default** gives the business default, else the built-in Home. Saving keeps the rows of widgets the person can't see right now.
2. **Settings › Widgets** (Owner) — the default Home (edited like edit mode, copies allowed; new members start with it), an on/off switch per widget, and business-wide settings (the weekly earnings goal).
3. **This week** (`scheduling.thisWeek`) — the week's visits, Wide; on phones the 7-day list from the week view; shows Away blocks and weekends.
4. **This week's earnings** (`quotes.earnings`) — see the Grid project's `blocks/home-widgets-plan.md`: accepted quotes ex GST in the week their work was finished, a GST row, the Owner's weekly goal, finished jobs with no accepted quote as $0 with a note; variation rules after the Quotes update.
5. **Analytics tiles** when the Analytics Block is built.

## What part 1 built

- Core: `HomeWidgetDef`, `WidgetSettingDef`, `cleanWidgetSettings`, `widgetTitle`, `widgetSize`, `canSeeWidget`, the shared `dateRangeSetting` and `topListLimitSetting`, and registry `allHomeWidgets()`, `homeWidget(id)`, `builtInHomeLayout(ctx)` with start-up checks (`packages/core/test/home-widgets.test.ts`).
- The core `home` Block: the three tables (migration `20261129130000_home_widgets`), `homeLayout`, `widgetsToDraw` (`blocks/home/test/layout.test.ts`), `GET /api/home/layout`, and the Needs attention and Shortcuts widgets.
- Widgets from today's Home: Overview, On site now (where you're booked or checked in, else the day's greeting and your next visit, which heads Today instead when Today is on the same Home: `docs/stage-2-projects.md` "On site now"), Active jobs and Active jobs (number) (Jobs), Today (Scheduling), Quotes out (Quotes), Wallet and Tickets running out (Wallet), Tools and gear (Assets).
- Home draws the person's widgets in both looks; `drawHomeWidgets` in `apps/web/src/blocks.tsx`.
- Nobody has a saved layout yet, so everyone sees the built-in Home. The Grid look now also shows Overview and Needs attention; the Soft look also shows On site now and Today; the Soft hero card's three tiles are now widgets in Add widget (not on the built-in Home).
