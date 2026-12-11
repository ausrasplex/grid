# Reports Block

Inspection and defect reports on a job. Each **item** is one issue with its photos, a **Title**, a **Severity** tag, where it is, notes and the **Standards** it breaks. The report starts with **Sections** of writing (Attendance, Recommendations…). The items can be turned into a **quote** to price the fixes, and once issued they go on the job's **Checklist**.

Decided with the owner on 11 Dec 2026. The planning notes are in the Grid project as `blocks/reports-plan.md`.

## Decisions

1. **The report and its items.** The report has a title, a date, who prepared it, its Sections and its own Standards. Each item has a Title, Severity, Location, Notes, Standards and photos. Anything left empty is left off the PDF.
2. **Saved on the job.** A job has a Reports list. Drafts can be changed. Once a report is **issued** (downloaded as final or emailed) that revision is frozen, like a sent quote. Changing it makes a new revision (Rev B).
3. **Business lists** in Settings › Reports: **Titles**, **Severity tags** and **Standards books**. Picked as chips; Titles can still be typed (and saved to the list from the item). Hide, never delete: reports keep their own copy of the words.
4. **Location** fills itself in: Building and Level from the first photo's area (until picked by hand), **Room** typed with suggestions (rooms already on this job's reports, then the Handover list through the core `jobRooms` hook), and later the **spot on the plan** for a pinned photo.
5. **Severity tag per item**: starters Dangerous (red), High (amber), Medium (yellow), Low (blue), Advisory (grey), plus the business's own. Colours are theme colours only: Amber is mixed from the theme's red and warning colours because the theme has no orange.
6. **Issued items go on the job's Checklist** as "Report: <Title>", unless Settings › Reports' switch is off. Each line remembers its item (`ChecklistItem.sourceBlockId` / `sourceRef`), so a later revision only adds new items.
7. **No client sign-off on reports.** The fix is quoted, and the client signs the quote.
8. **A heading with the business's own details** (logo, name, contact email and phone, ABN, licence, prepared by, date, report number) as a template element. Build step 3.
9. **Standards books are named individually with their version**: title (Wiring Rules), code (AS/NZS 3000) and version (2018), shown as AS/NZS 3000:2018. A new version is its own book. Each reference keeps a copy of the book's title, code and version, and the book it came from (`standardId`).
10. **Room for a Standards library Block** (later): see below.
11. **Quote from a report** (decided 11 Dec 2026): picked items become quote lines titled from the item, with the Severity tag in the line if asked ("Loose wiring (Dangerous)"). Every line is fixed; each can be switched to an optional extra.
12. **Sections** (decided 11 Dec 2026): repeatable Title and Message pairs at the start of the report, in order ("Attendance: I attended the site on behalf of…", "Recommendations: …"). They replaced the single Notes box.

## Screens

- **Settings › Reports** (`/reports/settings`, `reports.settings`): the Checklist switch, then Titles, Severity tags (name and colour) and Standards books (code, version, title), each with Add, move up, Change, Hide and Show.
- **The job page**: a **Reports** card once there's a report ("2 reports · 1 draft"), else "+ Report" in Add more. With Reports on, the **Report** button on Photos & notes opens the job's Reports list instead of the old print page.
- **A job's reports** (`/reports/job/<job>`): newest first, with Draft or Issued, and **New report** (title and date).
- **A report** (`/reports/<report>`): Details (title, date); **Sections** (add from suggestions: the business's used titles, then Attendance, Scope, Findings, Recommendations, Limitations, or a blank one; move up, remove, Save sections; empty ones are dropped); **Standards for the whole report**; **Items** (numbered, with the severity tag, location, notes, Standards and photo thumbnails; move up; tap to change); **Quote the fixes**; **Delete report**.
- **An item** (a sheet): Title chips and box (Save to the Titles list), Severity chips (None or a tag), Building and level (jobs with more than one area), Room with suggestions, Notes, Photos (Pick photos from the job's, numbered in the order tapped, or Take a photo), Standards (pick a book, then the clause, clause heading and note), and Take this item off the report.

## Quote from a report

**Make a quote** lists the items (all ticked), each with an **Optional extra** switch (off: a fixed line), and **Put the severity in each line** (on when any item has a tag). Each picked item becomes a line: qty 1, each, $0, the business's default tax code, for the costs to be filled in on the quote.

A job has one main quote (`docs/stage-2-projects.md` "Job first, then quote"), so:

| The job's quote | What happens |
|---|---|
| None yet | A new quote on the job, "Fixes – <report title>" |
| A draft | The lines are added to the end of it |
| Sent or accepted | A new job at the same site for the same client, with a new quote. When Variations are built this becomes a Variation instead |

The report lists the quotes made from it (`ReportQuote`). Quotes' history shows "Lines added: From report R-1001: 2 lines to price". Reports doesn't depend on Quotes: it asks through the core **`quoteFromLines`** hook (`blocks/quotes/from-lines.ts`), and the Quote the fixes card only shows when Quotes is on and the person has `quotes.create`. It works on drafts and issued reports.

## Room for a Standards library Block

A later Block will bring the business's Standards books into Grid, searchable, each named with its version. Reports is ready for it:

- Core hook **`standardsLookup`**: `search(ctx, text)` returns clauses (book title, code, version, clause, heading, extract, reference) and `open(reference)` gives the address to open one. `GET /api/reports/standards/search` asks every Block that answers it; the Search Standards box will only show when one does (`hasStandardsLibrary`).
- Every reference (`ReportStandardRef`) is stored the same way however it was added: `bookTitle`, `code`, `version`, `clause`, `clauseHeading`, `note`, `standardId` (the Settings book), `sourceBlockId` and `sourceReference` (the library's), and `extract` (only where the library's licence allows).
- `ReportStandard` has `sourceBlockId` and `sourceReference` too, to link a saved book to a library book later.

## Numbers and deleting

- Reports are numbered **R-1001** up per business and never reused (`NumberFloor` series `report`).
- **Delete report** (`reports.delete`, Owners and Admins) sends it to Settings › Recently deleted; Put back is Admin-only and needs the job. The clean-up removes it for good (`deleted-report`).
- A job with a report isn't empty, so it can't be deleted (`inUse`). Items move with their floor (`jobAreaMove`).

## Permissions

`reports.view` (Foreman, Employee, Viewer), `reports.edit` (Foreman, Employee), `reports.issue` (Foreman), `reports.delete` and `reports.settings` (Owners and Admins).

## Tables

`Report`, `ReportSection`, `ReportItem`, `ReportItemPhoto` (job photos by id, in order), `ReportStandardRef`, `ReportTitle`, `ReportSeverity`, `ReportStandard`, `ReportSettings`, `ReportQuote`. Migration `20261211010604_reports` (also adds `ChecklistItem.sourceBlockId` and `sourceRef`). Photos are read through Photos' `jobPhotosByIds()`.

## Build order

1. ✅ Database, Settings › Reports, permissions, the `standardsLookup` hook, the Checklist's link back (11 Dec 2026).
2. ✅ The Reports list and card on the job, the report screen with Sections, items and Standards (11 Dec 2026).
3. ✅ Quote from a report (11 Dec 2026).
4. Document type `reports.report` with the **Report heading**, Sections, Report Standards and Items elements and the starters (Photo report, Defect report, Inspection report); Download; **Issue** with revisions; items onto the Checklist (`reports.issued`, already handled by Checklists).
5. Email to client with tracking (`reports.sent`); attach to invoices (`jobAttachables`).
6. Plan cut-outs for pinned photos (`showPlanSpot` is already stored).
7. Later, its own plan: the Standards library Block.

## Still to decide

- Ticking an item's Checklist line marking the item fixed, for a "rectified" report with after photos.
- Whether the Wallet licence number prints on the heading by default (`Report.licenceId` is stored).
- Standards library: how books get in, and whether a book belongs to a person or the business.
