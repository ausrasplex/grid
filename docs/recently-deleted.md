# Recently deleted (decided and built Dec 2026)

Owners and Admins can delete jobs, quotes, invoices, clients, sites, assets and visits. Nothing goes straight away: it goes to **Recently deleted** first, where an **Admin** can put it back. After the set number of days the nightly storage clean-up removes it for good.

## What happens when something is deleted

- **Hidden from everyone straight away.** It leaves every list, picker, search, total and Home widget. Its page, `/go` link and QR tag stop finding it, and so does any link a client was sent (a quote's `/q/…`).
- **Admins see it** in **Settings › Recently deleted** (`/settings/deleted`, permission `companies.deleted.manage`, Admins only), one list per kind of thing, each line with who deleted it, when, and when it goes for good. **Put back** returns it exactly as it was.
- **Removed for good** by the nightly clean-up once Recently deleted runs out. That's the same setting photos and documents already used: **Settings › Storage**, 30 days by default (server admin). In dry-run mode or with the clean-up off, nothing is removed and the page says so.
- **Every step is in the activity log:** deleted, put back (`restored_from_deleted`), removed for good.

Deleted photos and documents keep their own lists (`storage.deleted` panels). Admins see them on Recently deleted with everything else; anyone else with storage access still sees them on Settings › Storage.

## Who can delete what

Each Block has its own Delete permission, Owners and Admins by default (no grants), so a custom role can be given just one. Putting back is one permission for everything, `companies.deleted.manage`, Admins only.

| Thing | Permission | Only when |
|---|---|---|
| Job | `projects.delete` | It's **empty** (see below), at any status. The business running it, with no other business on it. Typed job number, "I understand", 3-second wait. On the job's Settings page. |
| Quote | `quotes.delete` | It's a draft, or withdrawn, declined, expired or **voided** (a sent quote is withdrawn first, an accepted one voided first, like invoices). No invoice (not deleted or voided) was made from it. A never-sent draft can still be deleted by anyone who writes quotes (`quotes.create`), as before. |
| Invoice | `invoices.delete` | It's **voided**. A draft can be deleted by anyone who makes drafts (`invoices.create`). An approved, sent or paid invoice is a tax record: Void it first. |
| Client | `clients.delete` | No jobs, quotes or invoices. |
| Client business | `clients.delete` | Nobody's left at it. |
| Site | `sites.delete` | The business looks after it, and it has no jobs (any business's), no quotes, no gear left there, and no other business using it. On Site settings. |
| Building or level | `sites.structure.remove` | **Never used**: no job has ever covered it (any business, finished and Recently deleted jobs too) and nothing was ever filed to it (plans, photos, notes, quotes, report items, gear). A used one is archived instead. On Buildings & levels; see "Archiving and deleting buildings and levels" in `docs/stage-2-projects.md`. Put back checks a floor's name is still free. |
| Asset | `assets.delete` | Any time (the ⋯ menu). Retire is still the way to put away gear you've used. |
| Visit | `scheduling.visits.delete` | Any time (the visit on the job page). Cancel is still the everyday way to call one off. |

## Admins (decided and built Dec 2026)

**Admin** is a built-in role above Owner (`SYSTEM_ROLES`: Admin, Owner, Foreman, Employee, Viewer).

- **Admins can do everything.** Owners can do everything except put things back from Recently deleted. That's the one `adminOnly` permission (`companies.deleted.manage`); a Block marks a permission `adminOnly: true` to keep it from Owners by default. So an Owner's delete always has an Admin who can undo it.
- **Whoever sets up a business is its Admin.** A sole trader stays Admin. In a team, an Admin can make someone else Admin and then change their own role to Owner.
- **A business always has at least one Admin.** The last Admin can't change their own role, be removed or leave: make someone else Admin first (or delete the business).
- **Nobody changes someone who can do more than they can.** Only an Admin can make someone an Admin, or change or remove an Admin (an Owner lacks Put back, so the server refuses).
- **Deleting the business:** Owners and Admins, as before; only an Admin can restore it.
- **Businesses from before:** every Owner became an Admin (migration `20261201140000_admin_role`), so nobody lost anything. A custom role already called "Admin" was renamed "Admin (custom)".
- Asset fault and lost-gear emails go to Admins as well as Owners.

## Only when nothing uses it

A thing can't be deleted while something that isn't deleted still points at it: Grid says what, e.g. "Jo Client still has 2 jobs and 1 quote. Delete those first, then try again." Nothing disappears by surprise and nothing is taken with it, with one exception: an empty job's **draft and voided quotes** go to Recently deleted with it, at the same time, and come back when the job is put back (decided Dec 2026, when every quote got a job). Deleting a quote never takes its job. (Before Dec 2026 a quote's hidden **Quoting job** went with the quote; one already in Recently deleted still comes back with it.)

Every Block answers through its **`inUse` hook** (`packages/core/src/block.ts`), asked through `whatUses()` / `refuseWhileUsed()` / `freeToRemove()` (`packages/core/src/in-use.ts`). A new Block that keeps something pointing at a job, client, quote, site or asset adds to it.

### An empty job

Only a job set up by mistake can be deleted. A job with work in it is finished and archived instead (that frees space too). These stop a job being deleted:

- photos and notes, plan sheets, documents, handover lines
- quotes, except drafts and voided ones (they go with the job)
- invoices, even drafts
- booked or done visits (a cancelled visit doesn't count)
- ticked checklist items (unticked ones are just a to-do list)

Things already in Recently deleted don't count: they go with the job when it's removed for good. Deleting jobs with work in them (archived jobs, Nov 2026) is gone.

## Putting back

Only an Admin puts things back (every Block's Put back calls `requirePutBack()`). Put back checks again that the thing has somewhere to come back to, and says what to put back first: a job needs its client and site, a quote its client and job, an invoice its job, client and quotes, a visit its job, a client person their business. A quote brings its Quoting job back with it. A site isn't put back if a new site was made at the same address since. An asset whose barcode was linked to another asset in the meantime comes back without one.

## Removed for good

Each Block's `purgeDeleted` clean-up hook removes its own, with its files (quote and invoice PDFs, signing records, asset and fault photos, kit pieces and manuals, client pictures). A thing waits in Recently deleted while anything, even something else in Recently deleted, still points at it: a client goes the night after its last job does. An asset's QR tag stays revoked, so an old sticker still says it no longer works. Copies in Xero aren't touched.

## Numbers

Quote, job and asset numbers are never given out again, even once removed for good. Just before one goes, its number is kept in `NumberFloor` (core) and the number makers start above it. Invoice numbers already come from a counter, so a voided invoice's number is never used again either.

## Things deleted before this change

Never-sent quote drafts and removed clients and client businesses got a fresh 30 days in Recently deleted from the day this shipped, so nothing old disappeared the first night. Removed clients still named on jobs stay in Recently deleted until those jobs go. Assets deleted before this change had already lost their photos: they're left off the list and the clean-up removes what was left.
