# Scheduling Block

Status: **part 1 built (Nov 2026); part 2: the week view built (Dec 2026), the phone calendar feed and the away hint next.** Block id `scheduling`, **core** (`required: true`, always on; decided Nov 2026), pages at `/schedule`, API `/api/scheduling`, depends on `companies` and `projects`. Agreed in the Grid project's `blocks/scheduling-block-plan.md` (Nov 2026); this doc is the record in the repo.

## Principles

- **No extra data entry.** Booking a time is the only thing asked for. No clocking on or off, no actual start and finish times, no availability. Time off is optional and only for when you're away.
- **Sole traders first.** Works for one person with nothing to set up. Team features (assigning people, crew views) come later without reshaping the data.
- **Grid is the source of truth.** The phone calendar feed (part 2) is read-only.
- **Warn, never block.** A clash, a busy day or time off asks "Book anyway?".
- Keep it lean: fewer, useful views.

## Jobs have visits

- A job has **one or more visits**, each with its own day and time (rough-in, then fit-off weeks later). A job can start with one and get a second later without being made again.
- **Visits on the job page sit right under the Details** (panel slot `job.visits`), as a row of small **date cards** like Home's work week (decided Nov 2026): day, date and month, a yellow bar, then the time ("8:00 – 10:00", or All day, "to Fri 4" when it runs over days) and the label. Today's card has a yellow edge, a tentative one a dashed edge, a done one is faded with a tick. The row scrolls sideways when there are more than fit. Tapping a card opens a sheet with what can be done now: **Confirm**, **Mark done** (from its day on), **Not done yet**, **Change**, **Cancel** (and **Delete** for Owners). Every button has an icon, and Cancel and Delete don't repeat "visit" (decided Dec 2026). The main action (Confirm or Mark done) is full width with Change, Cancel and Delete side by side underneath, on phones too, two to a row when they don't fit; Cancel and Delete are red outlined buttons (Dec 2026). The Visits card looks like the job's Quote and Invoices cards (Dec 2026): a calendar icon, **Visits** with "Not booked yet" or "N cancelled" underneath, and an outlined **+** (Book a visit) on the right.
- A visit is **timed** (a start and finish on one day; the finish fills in from the business's visit length) or **all day**, over one or more days.
- **Tentative** ("builder says probably Thursday"): shown faded with a Tentative chip until **Confirm**.
- A visit is **Booked**, **Done** or **Cancelled**. Done can be undone ("Not done yet"); a visit can't be marked done before its day. Cancelled visits drop off the schedule and the job shows "1 cancelled" (Analytics leaves cancelled ones out). Cancel is the everyday way to call one off.
- **Deleting a visit** (decided and built Dec 2026, `docs/recently-deleted.md`): an Owner (`scheduling.visits.delete`) can delete a visit booked by mistake from its sheet on the job page. It goes to Recently deleted (off the Schedule, the job, Home and the warnings) and can be put back while its job is there. A cancelled visit doesn't stop a job being deleted; a booked or done one does.
- **Job status follows visits** without changing the job's own status (decided Nov 2026, see "Second status"):
  - Marking the last booked visit done asks **Mark job complete?** (only for people who can finish jobs). Never automatic.
  - A won job with no booked visit shows in **To be booked**.

## Second status: "Active • Scheduled"

Active jobs (won, not finished, not archived) get a **second status** from their visits, shown after Active. The job's own status (Active, Finished, Not won) never changes. An active job that hasn't started shows New or Quoted in place of Active ("New • To be booked", `stage-2-projects.md` "Job first, then quote"), and marking a visit done turns it Active. Worked out each time, in this order (cancelled visits don't count):

| Second status | When | Hint |
|---|---|---|
| **Scheduled** | at least one confirmed booked visit | "Next Thu 3 Dec" (or "Mark the last visit done" when every booked visit has passed) |
| **Tentative** | booked visits, but none confirmed | "Maybe Thu 3 Dec" |
| **Visits done** | every visit done, the job not finished | "Finish the job or book another" |
| **To be booked** | nothing booked | |

- Shown on the **job page** under its name ("Active • Scheduled · Next Thu 3 Dec"), as a chip on the **Jobs table** (/jobs) with a filter under Active (All active, Scheduled, Tentative, To be booked, Visits done, with counts), and as a chip on **every job list** (Home's active jobs, a site's, level's and client's jobs).
- Comes through the `jobSecondStatus` Block hook (`docs/ADDING_A_BLOCK.md`), one call for a whole list, so Jobs doesn't depend on Scheduling.
- Analytics counts from visits, not from these words.

## The Schedule (`/schedule`)

- **Agenda** (the default): Today and Tomorrow always, then each day with something on it, two weeks at a time (**Show the next 2 weeks**). Each visit: start time (or All day, or "Day 2" of a multi-day visit), job name, Tentative or Done, label, suburb, client, "until 10:00 am". Tapping opens the job.
- **Your time off** shows as one line on its first day: "Away Tue 1 Dec afternoon – Thu 3 Dec", not a run of empty days.
- **To be booked**: active jobs (won, not finished, not archived) with no booked visit. Either "Not booked yet", or "Every visit done (last Thu 3 Dec): book another or finish the job". **Book** opens the job with the booking sheet (`/jobs/<id>?book=1`).
- It shows the whole business's visits. While solo that's yours; teams get a "just mine" view later.

## Warnings when booking

Checked when a visit is booked or moved (not when it's renamed or confirmed). They come back as warnings in the booking sheet, at the top, with **Book anyway** or **Pick another time**:

- **Clash:** "Clashes with Rough-in at Smith St reno, 8:00 am – 10:00 am." Timed visits only: an all-day visit doesn't clash with timed ones.
- **Busy day:** your optional **Busy day warning** (Settings › Scheduling & time off, empty = off): "Thu 3 Dec will have 6 visits (your limit is 5)." Booked, done and tentative visits count; cancelled don't; a multi-day visit counts on each day.
- **Time off:** "You're away Wed 2 Dec (Annual)." An afternoon off leaves the morning free, and a morning off leaves the afternoon.
- Each person's own visits only (`Visit.assignedUserId`: whoever booked it, for now), so it carries over to teams.

## Time off

- **Shares the Leave Block's records** (core `companies`' `Leave` table; decided Nov 2026). Time off is the solo version of leave: the same form (type from Leave's list, from and to, morning or afternoon on the first and last day, a private note), the same "Away" wording, and **saved as approved** (the solo rule skips approval). When a team switches the Leave Block on, existing time off is just approved leave: nothing to move. Only approved leave blocks bookings.
- Kept in core so neither the Scheduling nor the Leave Block depends on the other. `approvedLeave()`, `myTimeOff()`, `saveTimeOff()`, `deleteTimeOff()` in `blocks/companies/leave.ts`.
- **Settings › Scheduling & time off** lists your time off from today on: add, change, remove.
- **Adding time off over booked visits** lists them after saving ("2 visits are booked while you're away"), with a link to each job. Nothing is moved or cancelled.

## Home

- **Grid look:** a **Today** card at the top with today's booked visits (time, job, label, suburb), when there are any.
- **Whose visits on Today** (decided Dec 2026): your own; people with **See everyone's visits on Home** (`scheduling.everyone.view`: Owner, Foreman) see the whole business's day, each visit labelled with who it's for (their first name, or "You"; no labels while solo). When nothing's on for you right now and On site now is on the same Home, Today's heading is the day's greeting ("Smoko?" / "Got a gap in the day!") instead of "Today · 2 visits booked", and On site now draws nothing, so there's one card (`docs/stage-2-projects.md` "On site now").
- **Soft look:** Needs attention gets **Not confirmed** rows for tentative visits in the next 7 days, and "**3 jobs to be booked**". (Its three tiles are already jobs, quotes and tickets.)

## Settings

- **Your own** (anyone who can see the schedule), at Settings › You › **Scheduling & time off** (`/schedule/settings`): Busy day warning, Time off.
- **Booking defaults** (`scheduling.settings`, Owner and Foreman), at the business's Settings › **Scheduling** (`/schedule/defaults`, moved off the person's page Dec 2026: they're the business's, saved once for everyone): a new visit's length (2 hours to start), and the working day (7:00 am – 3:30 pm to start; only for sizing the week view, never availability).
- The timezone is the server's `TZ` from the Unraid template. Visits are stored in UTC and shown in it; weeks start Monday.

## Permissions

| Key | Who | Lets them |
|---|---|---|
| `scheduling.view` | everyone | See visits on jobs and the Schedule; their own time off and busy day warning |
| `scheduling.visits.book` | Owner, Foreman, Employee | Book, change, confirm, cancel and mark visits done |
| `scheduling.settings` | Owner, Foreman | Booking defaults |
| `scheduling.everyone.view` | Owner, Foreman | Home's Today shows everyone's visits, with who each is for |

Finishing a job from "Mark job complete?" also needs `projects.complete`.

## Decided while building part 1 (Nov 2026)

- **No "Scheduled" job status; a second status instead.** The plan had *Scheduled* in the job's status list, but a new status would touch every place that checks for an active job (lists, Home, quotes), and missing one would quietly hide a job. So the status stays as it is and active jobs get a second status worked out from visits ("Active • Scheduled", see above). Analytics counts from visits too.
- **Scheduling is core** (`required: true`): every business books visits, so it's always on and doesn't appear as something to switch on in the Store. Nothing else changed: it's still its own Block in `blocks/scheduling`.
- **Leave lives in core** (`companies`), not in either Block.
- **Visits belong to whoever booked them** (`assignedUserId` is set); teams will pick a person.
- **Schedule sits after Quotes in the menus** (order 35), so the phone bar keeps Sites and Quotes; Schedule is under More on phones.
- Labels have quick picks (Rough-in, Fit-off, Service, Quote visit, Inspection) but are free text.

## What part 1 built (Nov 2026)

- The `scheduling` Block: `Visit`, `SchedulingSettings`, `SchedulingUserSettings`; core `Leave` with `LeaveType`, `LeaveStatus`, `DayPart` (migration `20261128120000_scheduling`).
- Finishing a job with visits still booked cancels the ones still to come; "Mark all done and finish" also marks the ones on or before today done (`jobLeftovers` hook, "Finishing with things left" in `docs/stage-2-projects.md`).
- Visits on the job page (now `job.visits`, under the Details), the booking sheet with warnings, Confirm, Done, Not done yet, Cancel, Mark job complete?.
- The Schedule: Agenda and To be booked. Home's Today card (Grid look) and Needs attention rows (Soft look).
- Settings › Scheduling & time off. Time off saving lists visits to move.
- `times.ts` (timezones, days a visit covers, part days) and `words.ts`, both tested. `scheduleJobs()` in projects gives a job's name, number, suburb and client to other Blocks.
- Core, so on for every business, new and existing.

## Part 2

- **Week view** (Mon–Sun) with drag to reschedule, "Full" and over-limit markers, greyed Away days, Block out from a day's ⋯ menu. **Built (Dec 2026)**, see below.
- **Calendar feed (iCal):** a private subscribe link per person, read-only. Event title job + label, location the job's address, description client, phone and a link back. Tentative marked "(Tentative)", time off as all-day "Away", the past 30 days and everything ahead. Regenerate to stop the old link.
- A date picker that greys out days you're away (the phone's own date box can't, so part 1 warns after picking).

## What part 2 built: the week view (Dec 2026)

- **Week** is a tab on the Schedule between Agenda and To be booked (`/schedule?show=week`). Whichever of Agenda and Week you picked last is remembered on that device.
- **‹ ›** go a week at a time and **This week** comes back. The heading says "Mon 7 – Sun 13 Dec 2026 · 4 visits".
- **Tablets and computers** get seven columns:
  - The grid runs over the business's working day (Settings › Scheduling), stretched to whole hours to fit any visit outside it. An hour is 60 px tall.
  - All-day visits sit along the top; a visit over several days shows on each of its days.
  - Timed visits that overlap sit side by side. Tentative ones have a dashed edge, done ones are faded with a tick, and a yellow line marks now on today.
- **Drag a visit** to another day or time to move it. It snaps to the quarter hour and keeps its length; an all-day visit moves by whole days.
  - The move gets the same warnings as booking (clash, busy day, time off). They come up as **Move anyway?** with **Put it back**.
  - Only booked visits move, and only for people who can book; done visits stay put.
  - Timed stays timed and all day stays all day (Change visit switches them).
- **Tap a visit** to open **Change visit**, the booking sheet, with a link to the job for Confirm, Mark done and Cancel. A done visit, or one you can't change, opens its job instead.
- **Day headings** show the date (today in yellow), **Full** when your own visits reach your busy day warning and **Over** past it (Settings › Scheduling & time off, empty = never), and **Away**.
- **Away shading:** your time off shades the whole day, or just the morning (up to 12 pm) or the afternoon.
- **A day's ⋯ menu** has **Block out this day**: the time off sheet with that day filled in, so the type and morning or afternoon can still be picked. When you're already away that day it has **Change time off** instead. Saving still lists any visits booked while you're away.
- **Phones** get the seven days as a list: day and date, Full or Over, Away, each visit's time (or All day, or Day 2) and label, and the ⋯ menu. Tapping a visit opens Change visit. Dragging is tablet and up only (decided in the plan: a list is easier on a phone).
- The agenda's `away` now carries the time off itself (id, type, both day parts, note) so the week can change it. `blocks/scheduling/ui/Week.tsx`.

## Later

- Client reminders by SMS or email the day before (off by default, a provider through the Unraid template).
- Teams: assign visits, crew view, "only see my visits", per-person feeds; who's away from the Leave Block.
- Repeating jobs (test & tag, maintenance). Public holidays by state.

## Ruled out

- Clocking on and off, actual vs booked times, availability and utilisation: they need extra typing.
- Travel time between jobs.
- Two-way calendar sync: Grid stays the one source.
