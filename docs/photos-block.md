# Photos & notes block (`photos`)

Status: **built** (phase 2b-lite, November 2026). An optional Block, on in the sole-trader starting set; add it from the Store for older businesses.

## What it does

- **Photos and notes on a job**, filed against the area they're about: a level, a building, or the whole job. A house job has one area, so nobody is asked.
- **Moving the job to another floor** takes its photos and notes with it; a photo pinned to a plan sheet goes wherever its sheet goes (`blocks/photos/move.ts`, see "Moving a job to another floor" in `docs/stage-2-projects.md`). A floor the job no longer covers still opens on the Photos & notes page.
- **Before / After tags** on photos, with filter tabs and counts on the Photos & notes page.
- **On the job page** (a `job.area` panel): a small **Photos & notes** link card like Plans and Documents (decided Nov 2026, so a long feed doesn't stretch the job page on a phone): the counts for the area you're in, and one row of the newest photos (4 on a phone, 6 on a tablet, 8 on a wide screen), the last one darkened with "+N" for the photos that don't fit. With nothing yet there's no card: "+ Photos" sits in the job page's Add more card instead (`job.addmore`). The job page's **Photo** and **Note** quick buttons (`job.quick`) open the camera for this job (`/photos/capture/<job>`) and the Photos & notes page with Add note open (`?note=1`). It opens the job's **Photos & notes page** (`/photos/job/<job>[/<building>[/<level>]]`), for that area or the whole job, with **Report** in the header. Newest first, grouped by day; runs of photos show as a grid, notes as cards between them.
- **Viewer:** full screen, swipe or arrow keys, caption, tag, area, who and when; download the full-size photo; edit or delete your own (Foreman and Owner can change anyone's).
- **Photo report** (`/photos/report/<job>`): Before, After and Other photos with captions and dates, for the customer or the CES. Print, or save as PDF from the print dialog. Prints without the app's menus.
- **Finished jobs are read-only** until reopened.

## Taking photos

- **Centre button:** for a sole trader with this Block on, the centre button is **Take a photo** (`docs/navigation.md` §5a). It opens a big **Open camera** button, or **Choose from your photos**.
- **Which job:** the job you're on now, or the one you used last. There's a one-tap change of job, then the area, Before/After and an optional caption. The same caption goes on every photo in a batch.
- **From a job's Photos & notes page:** **Add photos** lets the phone offer camera or library, and files them against the area you're looking at.

### When a photo was taken (decided and built 15 Dec 2026)

- A photo's date (`JobPhoto.takenAt`) is **when it was taken**, read from its camera details (EXIF `DateTimeOriginal`, with `OffsetTimeOriginal` when the phone wrote one), not when it was uploaded. Photos are sorted and dated by it everywhere (Photos & notes, the photo report, invoice attachments).
- **The phone reads it first.** Shrinking a photo before upload (a canvas redraw to 2560px) drops its camera details, so `prepareImage()` reads the date from the original file's first 1 MB before shrinking. It works for JPEG and HEIC photos and PNGs with an eXIf chunk (`readPhotoTaken()` / `photoTakenDate()` in `@grid/core`, `photo-taken.ts`).
- **The server checks too.** When an upload still has its details (the phone couldn't shrink it and sent the original), the server reads the date from the stored file and that wins. Otherwise it uses the phone's date.
- **Without camera details** (a screenshot, a photo sent through an app that strips them): Add photos uses the file's own date, a photo pin uses now, and the server falls back to now.
- **No time zone in the photo:** its clock is read as local time on the phone that uploads it, or in the server's TZ. A date more than a day in the future (a camera with its clock wrong) isn't used.
- **Photos uploaded before this change** keep the date they were given. Their stored copies were shrunk on the phone, so their camera details aren't on the server to read again.

## Without signal

- **Saved on the phone first.** Photos go into an outbox on the phone (IndexedDB) before anything is sent. The outbox is sent from **every page** (panel `shell.background`, Dec 2026), not just the Photos pages: before, Save photo took you back to the job page and the photos sat on the phone looking stuck. An upload that takes over 2 minutes (30 seconds for the small save after it) is given up and tried again later, so a weak signal can't leave it hanging on Uploading; photos are shrunk one at a time so older phones don't run out of memory; and if the phone's storage doesn't answer within 10 seconds, Save says so instead of sitting on Saving….
  - They upload one at a time, whenever there's signal: on opening the app, on coming back online, and every 30 seconds.
  - Basements and plant rooms lose nothing.
- **Shown while waiting.** On the job, photos still on the phone appear under **On this phone** marked Waiting / Uploading. A bar says "3 photos saved on this phone, waiting for signal".
- **Never twice.** Each photo's id is made on the phone, so a retry after a dropped connection never makes a second copy. A file uploaded before the connection dropped is reused.
- **If the server says no** (for example, the job was finished meanwhile), the photo stays on the phone, marked "Not saved", with **Try again** or **Remove**.
- **Smaller before sending.** The phone shrinks photos to 2560 px on the long edge before storing or sending them, and turns iPhone HEIC photos into JPEG. A typical upload is 1–3 MB.
- **What's left for phase 6:** the app pages themselves don't open offline yet (that needs the offline app). On the capture screen, saving without signal keeps you there, ready for the next photo.

## Files (core, used by later Blocks too)

- **Storage:** `StoredFile` table plus files on disk under `FILES_ROOT` (`<company>/<yyyy>/<mm>/<id>.jpg`). Each image gets two copies on upload with sharp: `thumb` (480 px) and `display` (2048 px), turned upright from the camera's orientation.
- **Upload:** `POST /api/files` (multipart, JPEG/PNG/WebP, 25 MB at most). The file belongs to nobody until a Block attaches it with `attachFile()`. Only the uploader can attach it, and only once.
- **A person's own files** (decided Nov 2026, the Wallet and My Assets): `POST /api/files?for=me` stores the file with the person, not a business: `companyId` null, `ownerUserId` set, on disk under `people/<userId>/<yyyy>/<mm>/`. No business needs picking. The Block attaches it with `attachFile(tx, id, { companyId: null, userId, blockId })`. A business's storage, clean-up and deletion never touch these; Settings › Storage (server) lists them as "People's own files".
- **Download:** `GET /api/files/<id>?v=thumb|display|original`. The owning Block's `fileAccess` check decides who may see it. Anyone else gets "not found". Files never change, so phones cache them.
- **Clean-up:** see "Storage clean-up" below.
- **Profile pictures** (Settings › Profile) are not `StoredFile`s, because a picture belongs to the person, not a business: one 512 px square JPEG (cropped around the face with sharp's "attention") at `avatars/<userId>/<random>.jpg`, kept in `User.avatarKey`. `POST`/`DELETE /api/session/avatar` sets or removes it and deletes the old one straight away; `GET /api/avatars/<userId>/<file>.jpg` serves only the current one, to anyone signed in. `avatarUrl()` (`@grid/db`) falls back to `User.image` from an outside sign-in, else initials. The stray-file sweep counts `avatarKey`s as known.

## Storage clean-up (built, phase 2c)

Two kinds of leftover files build up, and a clean-up handles both every night (2:30 am by default, server time).

### What it removes

1. **Unfiled uploads.** A photo can reach the server but never get filed against a job: the signal dropped between the two steps, then the photo was removed from the phone. These are removed after **7 days** (setting). If a phone comes back even later, the server answers "410 file gone" and the phone simply uploads the photo again from its own copy, so nothing is lost.
2. **Recently deleted.** Deleting a photo or note hides it straight away. For **30 days** (setting) it can be restored. After that the file and its smaller copies are removed from disk. The rows stay, marked purged, so the activity log still shows who added it, who deleted it and when.
3. **Deleted businesses.** A business deleted longer ago than Recently deleted keeps things is removed for good, files and all (see "Deleting a business" in `roadmap.md`). People's Wallet photos stay.
4. **Stray files, weekly.** Files on disk that the database doesn't know about are removed, if they're more than a day old: a crash part-way through an upload, or left-over `.tmp` files. "Run clean-up now" always includes this check.

**Never removed automatically:** photos on jobs, including finished and archived ones. Photos in a sent or signed document stay with that document (phase 3).

### Settings › Storage

- **Who sees it:** Owners and Foremen (`companies.storage.manage`).
- **Recently deleted:** each business's deleted photos (with thumbnails) and notes. Each row shows the job, who deleted it and when, its size, and **"Removed for good in N days"**. Select some or all, then **Restore** (back where they were on the job) or **Delete now** (gone for good straight away).
- **Unfiled uploads:** thumbnail, who uploaded it and when, size, and when it'll be removed. Select, then **Delete now**.
- **Clean-up history:** every nightly run, "Run clean-up now" and "Delete now". Each shows when it ran, who ran it, how many items and how much space. Tap a run to see each item ("Photo "Old fuse board" on Add 4 power points (J-1002), deleted by Jesse on 7 Nov · 79 KB"). Dry runs are marked and list what would have gone. A business sees runs that touched its own things; the server admin can switch to the whole server.
- **Server admin only:**
  - **Space used:** per business and in total, plus free space on the files share.
  - **Clean-up settings:** remove unfiled uploads after N days; keep Recently deleted for N days (both 1–365); clean-up On, Dry run or Off; the time it runs.
  - **Run clean-up now.**
- **When it's not On:** a banner says the clean-up is in dry-run mode or switched off.

### How it runs

- **Scheduled jobs:** **pg-boss** (queue in the same Postgres, schema `pgboss`), started in `instrumentation.ts`, inside the app container. A tick every 15 minutes runs the clean-up once the set time has passed and it hasn't run since. A server that was off at 2:30 therefore catches up when it starts.
- **Turning it off:** `JOBS=off` turns the runner off (e.g. a second app container).
- **One at a time:** a run that's still going blocks a second one. A run that never finished (server stopped) stops blocking after 30 minutes.
- **Each Block purges its own:** the clean-up asks every Block with a `cleanup` hook to purge what's past Recently deleted. Photos is the first; plans and documents will add theirs.
- **Settings:** stored in `ServerSetting` (key `storage`) and changed only in the app; a new server starts at 7 days, 30 days, On, 02:30. They're deliberately not environment variables. The template's `TZ` makes the time local.

### Data

- `StoredFile.purgedAt`.
- `JobPhoto` / `JobNote`: `deletedById`, `purgedAt`, `restoredAt`, `restoredById`.
- `ServerSetting`.
- `CleanupRun`: trigger, mode, who, when, summary, error.
- `CleanupItem`: business, kind, label, size, applied or dry run.

## Data

- `JobPhoto`: `id` (from the phone), `projectId`, `companyId`, `buildingId?`, `levelId?`, `fileId`, `caption?`, `tag` (`NONE | BEFORE | AFTER`), `visibility` (`PRIVATE | SHARED`, default PRIVATE), `takenAt` (when it was taken, from its camera details: see "When a photo was taken"), `takenById`, `deletedAt`, and the photo pin (4b): `planSheetId?`, `planX?`, `planY?`.
- `JobNote`: `projectId`, `companyId`, area, `body`, `visibility`, `createdById`, `deletedAt`.
- `PhotoComment` ("Notes" on a photo; named so it isn't mixed up with `JobNote`): `photoId`, `projectId`, `companyId`, `body`, `createdById`, `createdAt`, `updatedAt`, `deletedAt`. See "Notes on a photo" below.
- **Visibility** is stored now (roadmap rule 6). Others on a job only see SHARED records. The choice appears once there's a contract chain (2b).
- **Permissions:**
  - `photos.view`: everyone.
  - `photos.add`: Employee and up; includes changing your own.
  - `photos.manage`: Foreman and Owner; change anyone's.

## Notes on a photo

- **Decided (tweaking 4b):** each photo has a running list of **dated notes from anyone in the business** ("Cable run behind wall, 450 mm down"), oldest first, with who wrote it and when. This is separate from the one-line caption.
- **Plan photo pins:** the "Pin a photo here" card has a Note box. The note travels with the photo through the offline outbox and becomes its first note (on the first photo when several are picked). Tap a pin to read every photo's notes and add more.
- **Job photos:** the photo viewer has **Notes · 2** (or **Add a note**), opening the list in a sheet. Thumbnails with notes show a small note count.
- Adding a note needs `photos.add` and an active job (not finished). Change or delete your own; Owner and Foreman (`photos.manage`) can change anyone's. Deleting is soft and audited.
- Only your business's notes show for now; sharing up the contract chain comes with 2b.
- API: `GET`/`POST /api/photos/<photoId>/notes`, `PATCH`/`DELETE /api/photos/photo-notes/<noteId>` (each returns the photo's notes); `POST /api/photos` takes `note`.

## Later

- **Custom report templates:** the built-in report becomes one of several templates a company can design in the templates Block (`docs/templates-block.md`, "Report templates").
- **Reports Block** (Dec 2026, `docs/reports-block.md`): saved inspection and defect reports with items, severity, Standards and Sections. With it on, the Report button here opens the job's Reports list; without it, this page's fixed report stays. Photos gives it `jobPhotosByIds()`.
- ~~Photo pins on plans~~: built in 4b (`docs/plans-block.md`, "Photo pins"). Moving a pin is still to come.
- **On the site page:** photos on earlier jobs at an address.
- **Quotes:** attaching photos to quotes (phase 3).
- **Team members checked in to a site** get Photo in the Actions menu (phases 7–8).
