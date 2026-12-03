# Analytics Block

Status: **part 1 built (Dec 2026)**. The planning record is the Grid project's `blocks/analytics-block-plan.md`; this doc is the one to keep up to date.

A few useful numbers about the business, worked out from what Grid already keeps. Optional Block (add it from the Store).

## Principles

- **No extra data entry.** Every number comes from what people already do in Grid (clients, jobs, visits, time off). A metric that needs someone to type more doesn't go in.
- **Lean.** Fewer, useful metrics.
- **A rough guide, not accounting.**
- **Top N first.** Ranked lists show the top few on Home (Top: 3, 5 or 10); the full view has them all.

## Tiles are Home widgets (decided Dec 2026)

The plan had its own Analytics dashboard and Settings › Analytics. Since Home widgets were built, Analytics uses them instead (`docs/home-widgets.md`):

- **Each metric is a Home widget** (`analytics.*`), added with Edit Home › Add widget. Every one allows copies, each with its own **Dates** (This week / This month / This quarter / This financial year) and, for ranked ones, **Show the top** 3 / 5 / 10, set in ⋯ → Settings. The title follows the dates ("Top suburbs · This month"). Settings are per person, saved with their Home.
- **On/off for the business** is Settings › Widgets (the Owner's switch per widget), not a separate Settings › Analytics. None are on the built-in Home; people add the ones they want.
- **Tapping a tile** ("See all", or the tile itself for number tiles) opens its **full view** at `/analytics/<metric>/<range>`, on the widget's dates, with the four date ranges to switch between. `/analytics` lists the full views.
- **Who sees it**: **See analytics** (`analytics.view`), no grants: Owners and Admins, or a role the Owner gives it to. Without it the widgets aren't offered and the pages say so.
- Ranked lists: biggest first, ties in alphabetical order so the order never jumps around; fewer than N shows what there is; nothing at all says "Not enough data yet."

## Dates

All in the server's timezone (`TZ`), from plain days. Weeks run Monday to Sunday; quarters are calendar quarters; the financial year runs 1 July to 30 June ("FY 2026–27"). Each range compares with the one before it (last week, last month, last quarter, last financial year). `blocks/analytics/periods.ts`, tested.

## Metrics in part 1

| Widget | id | Full view | What counts |
|---|---|---|---|
| Lead sources | `analytics.leadSources` | `lead-sources` | Jobs that came in (were created) in the dates, by the job's own "How this job came in", else its client's "How did they find you?". Hidden lead sources still count. No lead source: "Not recorded", shown in the line under the title and the full view, never ranked. Tile: top N with % share of the recorded ones. Full view: all of them, Not recorded, and each against the period before. |
| New vs repeat clients | `analytics.newVsRepeat` | `new-vs-repeat` | Clients with a job that came in in the dates: **new** if that's their first job ever with the business, **repeat** if they'd had one before. Jobs with no client aren't counted. Full view: both lists of clients. |
| Top suburbs | `analytics.topSuburbs` | `top-suburbs` | Jobs that came in in the dates, by the suburb of the job's site (suburb and state, so Richmond VIC and Richmond NSW are different). Sites with no suburb are counted separately. Full view: every suburb. |
| Jobs finished | `analytics.jobsCompleted` | `jobs-finished` | Jobs marked finished in the dates, by `completedAt`, still finished now: a reopened job stops counting, and finished again it counts on its new day (once, never twice). Tile: the number and the period before with ↑/↓ %. Full view: a column per week and the list of jobs. |
| Visits per week | `analytics.averageVisitsPerWeek` | `visits-per-week` | Visits booked or done, not tentative or cancelled; a visit over several days counts once per day. Divided by the weeks counted: weeks touching the dates up to this week (weeks still to come don't drag it down), less **weeks away** (Monday to Friday all whole days of approved time off for everyone in the business; a sole trader, just them). Tile: "4.5 visits a week · across 3 jobs", and how many weeks away were left out. Full view: a column per week, Away weeks marked. |
| Busiest days | `analytics.busiestDays` | `busiest-days` | The same visit-days by day of the week, busiest first (ties in week order). Top N caps at 7. |

Visits are the whole business's (everyone's), since these are business numbers.

Jobs counted are the business's own (`hostCompanyId`) and ones it's on in someone else's contract chain; deleted jobs never count.

## Still to build

- **Money** (needs Quotes): Quote win rate (overall and by lead source), Average job value.
- **Materials** (needs Quotes): Top materials, Van list, Rough margin per material, Spend by supplier.
- Lead sources' trend over time, and a map for Top suburbs, in their full views.
- A custom date range in the full views.
- Later, for larger businesses: per-worker breakdowns, CSV export, a monthly summary.

## How it's built

- `blocks/analytics/block.ts`: the manifest with the six widgets and `analytics.view`. Depends on clients, sites, projects and scheduling (core).
- `periods.ts`: date ranges, weeks, ranking, percent change, busiest days (no database; `test/periods.test.ts`).
- `service.ts`: live database queries per metric (`leadSources`, `newVsRepeat`, `topSuburbs`, `jobsCompleted`, `completedJobsDetail`, `workload`). No tables of its own: nothing is stored, so switching a widget on shows the full history.
- `ui/index.tsx`: the widgets and the full-view page. Scheduling's index now also exports `daysBetween`, `partOn` and `TimeOffDays` for the weeks away.
