# Home widgets

Status: agreed Nov 2026. **Parts 1–4 built** (see "What part 1 built" to "What part 4 built"); Analytics tiles came with the Analytics Block (`docs/analytics-block.md`). The planning record is the Grid project's `blocks/home-widgets-plan.md`; this doc is the one to keep up to date.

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
- A copy's settings belong only to that copy: a copy's Top: N and dates don't change any other copy.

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
| 50 | This week | `scheduling.thisWeek` | Wide |
| 60 | Active jobs | `projects.activeJobs` | Normal |
| 70 | This week's earnings | `invoices.earnings` | Normal |
| 80 | Shortcuts | `home.shortcuts` | Normal |

- Offered in Add widget but not on the built-in Home: **Active jobs (number)** `projects.activeJobsNumber`, **Quotes out** `quotes.quotesOut`, **Wallet** `credentials.wallet`, **Tickets running out** `credentials.expiring`, **Tools and gear** `assets.attention`, **Fortnight** `scheduling.fortnight`, **Calendar** `scheduling.calendar`, and every Analytics tile (`docs/analytics-block.md`).
- Ruled out: a "Business performance" widget with labour costs and gross profit (labour costs need time or wage entry).

## Who sees what

Before a widget is drawn, core checks:

1. its Block is on for the business;
2. the Owner hasn't switched it off for everyone (Settings › Widgets);
3. the person has its `permission` (e.g. Earnings needs `invoices.earnings.view`; the Owner always has every permission, other roles get it through `grants` or the Owner's role settings);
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

`homeLayout(ctx)` (`blocks/home/service.ts`) picks the person's own layout, else the business default, else the built-in Home, and `widgetsToDraw` (`blocks/home/layout.ts`, tested) applies the checks above. API: `GET /api/home/layout`, `PUT /api/home/layout` (edit mode's Done), `POST /api/home/layout/reset` and `GET /api/home/widgets` (the Add sheet). Everyone edits only their own Home, so these need no permission beyond being in the business. Saving and resetting write the activity log ("Home layout"). Deleting a business removes its rows (`purgeCompany`).

## Still to build

1. More Analytics tiles (money and materials), see `docs/analytics-block.md`.

## What part 1 built

- Core: `HomeWidgetDef`, `WidgetSettingDef`, `cleanWidgetSettings`, `widgetTitle`, `widgetSize`, `canSeeWidget`, the shared `dateRangeSetting` and `topListLimitSetting`, and registry `allHomeWidgets()`, `homeWidget(id)`, `builtInHomeLayout(ctx)` with start-up checks (`packages/core/test/home-widgets.test.ts`).
- The core `home` Block: the three tables (migration `20261129130000_home_widgets`), `homeLayout`, `widgetsToDraw` (`blocks/home/test/layout.test.ts`), `GET /api/home/layout`, and the Needs attention and Shortcuts widgets.
- Widgets from today's Home: Overview, On site now (where you're booked or checked in, else the day's greeting and your next visit, which heads Today instead when Today is on the same Home: `docs/stage-2-projects.md` "On site now"), Active jobs and Active jobs (number) (Jobs), Today (Scheduling), Quotes out (Quotes), Wallet and Tickets running out (Wallet), Tools and gear (Assets).
- Home draws the person's widgets in both looks; `drawHomeWidgets` in `apps/web/src/blocks.tsx`.
- Nobody has a saved layout yet, so everyone sees the built-in Home. The Grid look now also shows Overview and Needs attention; the Soft look also shows On site now and Today; the Soft hero card's three tiles are now widgets in Add widget (not on the built-in Home).

## Edit mode

- **Edit Home** sits under the widgets. In edit mode a note at the top says nothing changes until Done, and **Cancel** and **Done** stay pinned at the bottom of the screen.
- Each widget gets a bar on top: a **drag handle**, its name, a **⋯** menu and a red **–** to remove it. What the widget shows is dimmed underneath and can't be tapped.
- **Sizes (decided Dec 2026):** normal is one column, wide two, **full width** the whole row (three columns on desktop, two on tablets; phones show everything full width). Every widget can be full width as well as the sizes its Block gives it (`widgetSizes()` in core). **Drag a widget's right edge** (tablets and up) to resize it: it snaps to whole columns, to the nearest size the widget comes in; with a keyboard, the arrow keys on the edge.
- **Drag** by the handle with a mouse or a finger, on any screen size; with a keyboard, Space on the handle then the arrow keys. **⋯** has Settings, Move up, Move down, the sizes it comes in (Normal size, Wide, Full width, the current one ticked), Duplicate (only for widgets that allow copies; the copy goes straight after the original) and Remove.
- **Remove** has no confirm: "Removed “Today” · Undo" shows for a few seconds.
- **+ Add widget** opens a sheet grouped by Block with each widget's icon and description, "On Home" or "On Home ×2", single-copy widgets already on Home greyed out, and widgets of Blocks that are off greyed with "Add Quotes from the Store to unlock this." Widgets the Owner switched off or the person can't see aren't listed. New widgets go to the bottom.
- **⋯ → Settings**: a **Name** of its own (empty, or the widget's own name, means the widget's own title; up to 60 characters) and the widget's settings, drawn by type: a list for choices, a switch for on/off, a box for numbers and money (typed in dollars, kept in cents).
- Only the server can draw a widget, so one added, copied or with changed settings shows "Shows here when you press Done." until then. A widget that's handing its spot to another right now (On site now while its greeting heads Today) shows that it is, so it can still be moved or removed.
- **Done** saves the whole Home in the order shown and draws it again. The server checks it all again: widgets the person can't add are dropped, second copies of single-copy widgets dropped, sizes and settings checked, names trimmed. Widgets on their Home they can't see right now (Block off, switched off by the Owner, no permission) aren't in edit mode and aren't touched, so they come back to the same spot.
- **Reset to default** asks first ("Your own layout goes"), then drops the person's own Home so they get the business default, else the built-in Home. Someone already on the default just gets this edit undone.

## What part 2 built

- Edit mode as above: `blocks/home/ui/HomeEditor.tsx` (exported as `@grid/block-home/editor`), with drag from `@dnd-kit` like the template editor. Home's page draws the widgets on the server and hands them to it.
- `widgetChoices` and `placementsToSave` in `blocks/home/layout.ts` (tested), `saveHomeLayout`, `resetHomeLayout` and `homeWidgetChoices` in the service, the new routes, and "Home layout" in the activity log.
- New icons in `@grid/ui`: `grip`, `minus`, `copy`, `sliders`.

## Settings › Widgets (Owner)

At `/settings/widgets`, under the business's settings. Owners and Admins only: the permission **Set up the business's Home widgets** (`home.widgets.manage`) has no grants, so Foremen and others don't get it unless the Owner gives it to a custom role.

- **Default Home**: says whether the business uses Grid's built-in Home or its own, with the widgets in it, and **Edit the default Home** (`/settings/widgets/default`). That's the same edit mode as Home, always on, with widgets drawn as they look for the Owner. Done saves it and goes back to Settings › Widgets; Cancel goes back without saving. **Back to Grid's built-in Home** (asks first) drops the business's own default. New members, and anyone who presses Reset to default, get it. Nobody's own Home changes when the default changes.
- **Widgets**: every widget in Grid, grouped by Block, with a switch each. Off: nobody in the business can add it and it leaves every Home (rows are kept, so switching it back on returns it to the same spots with the same settings). A widget whose Block is off says "Add <Block> from the Store to use it"; its switch still saves for when the Block is added.
- **Business-wide settings**: a switched-on widget with `companySettings` shows them under its switch with Save (the weekly earnings goal will be the first). Money is typed in dollars and kept in cents; empty means not set.
- Every change writes the activity log: "business default Home" (added, changed, reset) and "Home widget" (turned on, turned off, changed).

## What part 3 built

- Settings › Widgets (`apps/web/src/app/(app)/settings/widgets`, `blocks/home/ui/WidgetsSettings.tsx` as `@grid/block-home/settings`) and the default Home editor (`HomeEditor` with `target="business"`).
- The `home.widgets.manage` permission and the "Widgets" menu item in the business's settings.
- Service: `businessDefaultLayout`, `saveBusinessDefault`, `resetBusinessDefault`, `listWidgetSwitches`, `saveWidgetSwitch`; `widgetSwitches` in `layout.ts` (tested). Routes: `GET/PUT /api/home/default`, `POST /api/home/default/reset`, `GET /api/home/switches`, `PUT /api/home/switches/:widgetKey`.
- `SettingField` (`blocks/home/ui/SettingField.tsx`), shared by ⋯ → Settings and Settings › Widgets.
- Activity log words "Turned on" and "Reset"; edit mode's log actions now read "Added" and "Changed".

## This week (Scheduling)

`scheduling.thisWeek`, Wide by default (Normal allowed), on the built-in Home after Needs attention.

- Monday to Sunday of this week (server timezone), from the Schedule's `agenda`: each day's visits that aren't cancelled, and your time away ("Away", "Away morning", "Away afternoon", "Away some hours").
- Whose visits: your own, or everyone's for people with "See everyone's visits on Home" (`scheduling.everyone.view`), each labelled with who it's for (no labels while solo), the same as Today.
- **Wide** from tablet up: seven columns, today outlined, each visit as its time and "Label – Job", tap to open the job. **Phones, and Normal size**: a list of the seven days, past days dimmed, "Nothing booked" on empty days.
- Tentative and done visits are dimmed; done ones have a tick. A visit over several days shows on each day.
- The heading line says the dates and how many visits ("Mon 30 – Sun 6 Dec · 2 visits"), with Schedule to open `/schedule`.

## Fortnight (Scheduling)

`scheduling.fortnight`, Wide by default (Normal allowed), from + Add widget (not on the built-in Home). Decided Dec 2026, from a mockup.

- This week and next: Monday of this week to Sunday of next week (server timezone), from the same `agenda` and drawn the same way as This week (`WeekGlance`): columns on Wide from tablet up, the list on phones and Normal, Away chips, tentative and done dimmed, ticks on done visits, who each visit is for.
- **One week at a time** at every size (decided Dec 2026: easier to see each week than one long list). Under the heading, ‹ and › step between "This week" and "Next week", with the week's dates and visit count and two small dots for which week is showing. ‹ is greyed on this week, › on next week. It always opens on this week.
- The heading line covers both weeks: "7 – 20 Dec · 17 visits", with Schedule to open `/schedule`.

## Calendar (Scheduling)

`scheduling.calendar`, Normal by default (Wide allowed), from + Add widget. Decided Dec 2026, from a mockup.

- The month as a calendar, Monday first, whole weeks (days from the months either side shown faded, without dots). Today's date is in a filled circle.
- **Dots**: one for each visit that day that the person sees (their own, or everyone's with "See everyone's visits on Home"), up to four, then a "+". **Hollow** dots are tentative. Past days' dots are faded. Cancelled visits don't count.
- **Busy days**: against your own busy day warning (Settings › Scheduling & time off), the same as the week view: the dots turn the warning colour at the limit (**Full**) and red past it (**Over**). Only your own visits count towards it. No limit set, no colours.
- **Away**: a day away all day is shaded with a line along the bottom; part of a day away has a short bar under the dots.
- **Tap a day** to show its visits under the calendar (beside it on Wide from tablet up): the day, how many visits and how many tentative, Full/Over and Away chips, then each visit with its time, "Label – Job", suburb and who it's for, tapping through to the job. It opens on today.
- ‹ and › change month (loaded from `GET /api/scheduling/agenda`, kept while Home is open); **Today** comes back to this month and today.
- A legend under it: Visit, Tentative, Full and Over (only with a busy day limit set), Away.
- The heading line: "December 2026 · 29 visits", with Schedule to open `/schedule`.

## This week's earnings (Invoices)

`invoices.earnings`, needs the Invoices Block and **See earnings** (`invoices.earnings.view`, no grants: Owners and Admins, or a role the Owner gives it to). On the built-in Home after Active jobs.

**Changed Dec 2026:** earnings come from **invoice payments**, not accepted quotes (first built in Quotes as `quotes.earnings`; migration `20261204090000_earnings_from_invoices` moved everyone's placed widgets, the Owner's switch and weekly goal, and roles given the old permission over to the new ids).

- **What counts**: every **payment** that came in this week, **part payments included** (deposits, progress payments), by the day it was paid (Monday to Sunday in the server's timezone). Paid in Grid or read back from Xero, the same. Payments on voided or deleted invoices don't count.
- **Amounts**: each payment is split into ex tax and tax in the same proportion as its invoice as approved (its snapshot): $1,100 paid on a $2,200 invoice with $200 GST is $1,000 + $100 (`splitPayment` in `maths.ts`, tested). Later settings changes never move them.
- **Shown**: the total ex tax in whole dollars ("$4,250"), the week's dates, then the goal: a bar, "70.8% of the goal" or "Goal reached", and "$1,750 to go"; how many payments came in and on how many invoices, with a link to Invoices. Along the bottom: Weekly goal, Last week (with ↑/↓ % against it) and "GST this week" (the tax name on the business's invoices).
- **Weekly goal**: the widget's business-wide setting "Weekly goal (ex GST)" in Settings › Widgets (`weeklyEarningsGoal`, cents). Not set: "No weekly goal set", with a link to Settings › Widgets for people who can set it, and no bar.
- Money that's come in, not accounting: Xero (or your accountant) is still the books.

### Expected this week (decided Dec 2026)

An **estimate** of what this week's jobs could add if each is paid this week, shown in the same widget (never in the This week calendar: that's seen by the whole team, earnings only by people with See earnings).

- **Which jobs:** active or finished jobs with a **confirmed** visit this week (tentative and cancelled visits don't count). A job counts even if it has more visits after this week, in case it's finished this week. Unpaid invoices from earlier weeks aren't added.
- **How much, ex tax:** what's still owing on the job's invoices (approved ones split as approved, drafts from their lines); with no invoice, its accepted quotes; with neither, nothing, and it's listed as "No price yet". What's already been paid this week is in the real figure, never twice.
- **With the goal:** the bar fills solid for what's been paid, then lighter for the expected amount, up to the goal. Under it: "Could reach the goal if this week's jobs are paid this week ($250 over)" or "Even if this week's jobs are all paid, $X short of the goal". Without a goal, just the line below.
- **Up to $6,250 with this week's 3 jobs · estimate** opens to the jobs counted, each with its amount ("owing", "quoted" or "No price yet") and a note on how it's worked out.
- Each copy of the widget has a switch, **Show what this week's jobs could add** (`showExpected`, on by default), in ⋯ › Settings.
- Built in `expectedEarnings()` in `blocks/invoices/earnings.ts`.

## What part 4 built

- This week: `ThisWeek` in `blocks/scheduling/ui/index.tsx`, the manifest entry. Its week is drawn by `WeekGlance.tsx` (shared with Fortnight since Dec 2026) from `glanceDays()` in `ui/glance.ts` (whose visits, who for, time words).
- Fortnight and Calendar (Dec 2026): manifest entries in `blocks/scheduling/block.ts`, server parts `Fortnight` and `Calendar` in `ui/index.tsx`, the screens `ui/FortnightWidget.tsx` and `ui/CalendarWidget.tsx`, and the date sums in `blocks/scheduling/calendar.ts` (month grid, week dates, Full/Over, dots; tested in `test/calendar.test.ts`).
- This week's earnings: now `blocks/invoices/earnings.ts` (`earningsSummary`) and `blocks/invoices/ui/EarningsWidget.tsx`, the `invoices.earnings.view` permission and the widget with its `weeklyEarningsGoal` business setting. Invoices depends on Scheduling (core) for its week helpers; Scheduling's index also exports `addDays`. (First built in Quotes from accepted quotes; moved Dec 2026.)

