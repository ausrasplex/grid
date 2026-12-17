# Reports Block

Inspection and defect reports on a job. Each **item** is one issue with its photos, a **Title**, a **Severity** tag, where it is, notes and the **Standards** it breaks. The report starts with **Sections** of writing (Attendance, Recommendations…). The items can be turned into a **quote** to price the fixes, and once issued they go on the job's **Checklist**.

Decided with the owner on 11 Dec 2026. The planning notes are in the Grid project as `blocks/reports-plan.md`.

## Decisions

1. **The report and its items.** The report has a title, a date, who prepared it, its Sections and its own Standards. Each item has a Title, Severity, Location, Notes, Standards and photos. Anything left empty is left off the PDF.
2. **Saved on the job, sent like a quote.** A job has a Reports list. Drafts can be changed. **Send** emails it or marks it sent ("I'll send it"); that version is frozen as Rev A with its PDF kept, like a sent quote. **Edit (new revision)** makes a draft that goes out as Rev B. The screens say Sent; the code's status is `ISSUED`.
3. **Business lists** in Settings › Reports: **Titles** and **Severity tags** (Standards books moved into the Standards Block, Dec 2026). Picked as chips; Titles can still be typed (and saved to the list from the item). Hide, never delete: reports keep their own copy of the words.
4. **Location** fills itself in: Building and Level from the first photo's area (until picked by hand), **Room** typed with suggestions (rooms already on this job's reports, then the Handover list through the core `jobRooms` hook), and later the **spot on the plan** for a pinned photo.
5. **Severity tag per item**: starters Dangerous (red), High (amber), Medium (yellow), Low (blue), Advisory (grey), plus the business's own. Colours are theme colours only: Amber is mixed from the theme's red and warning colours because the theme has no orange.
6. **Sent items go on the job's Checklist** as "Report: <Title>", unless Settings › Reports' switch is off. Each line remembers its item (`ChecklistItem.sourceBlockId` / `sourceRef`), so a later revision only adds new items.
7. **No client sign-off on reports.** The fix is quoted, and the client signs the quote.
8. **A heading with the business's own details**: Grid's Document header element (logo, name, contact email, phone, ABN) with the report's lines (report number, revision, date, prepared by, licence). The licence is picked from the preparer's own Wallet on the report (`licenceId`, its number copied into `licenceLabel`), and only by them.
9. **Standards books are named individually with their version**: title (Wiring Rules), code (AS/NZS 3000) and version (2018), shown as AS/NZS 3000:2018. A new version is its own book. Each reference keeps a copy of the book's title, code and version, and the book it came from (`standardId`).
10. **Room for a Standards library Block** (later): see below.
11. **Quote from a report** (decided 11 Dec 2026): picked items become quote lines titled from the item, with the Severity tag in the line if asked ("Loose wiring (Dangerous)"). Every line is fixed; each can be switched to an optional extra.
12. **Sections** (decided 11 Dec 2026): repeatable Title and Message pairs at the start of the report, in order ("Attendance: I attended the site on behalf of…", "Recommendations: …"). They replaced the single Notes box.
13. **Laid out like a quote** (decided 11 Dec 2026): the job page's Reports card looks like the Quote card (+ on the right, the reports listed underneath), and a report's page like a quote's (the title, number and status, Job and PDF buttons; Send at the bottom; the Sent card, Sent versions and Emails).
14. **Standards only with a Standards Block installed** (decided 11 Dec 2026): until then the report's Standards card, each item's Standards, Settings › Reports' Standards books and the PDF's Standards are all hidden. The tables, routes and the PDF's Standards element are kept for it. Built: see "Standards (the Standards Block)" below.

## Screens

- **Settings › Reports** (`/reports/settings`, `reports.settings`): the Checklist switch, then Titles and Severity tags (name and colour), each with Add, move up, Change, Hide and Show. With the Standards Block on, a Standards books card points to `/standards`, where the books now live.
- **The job page**: the **Reports** card (`job.money`, beside the Quote card, `ui/JobReports.tsx`): "Reports", **+** for a new report (`/reports/job/<job>/new` opens New report), and each report underneath with its number, Draft or Sent, Rev, title, date and item count. "No reports yet" while empty. With Reports on, **Report** in the ⋯ menu on Photos & notes (with Add note and Add photo, Dec 2026) opens the job's Reports list instead of the old print page.
- **A job's reports** (`/reports/job/<job>`): newest first, **New report** in the page header (title and date).
- **A report** (`/reports/<report>`), laid out like a quote: the header has the title, the number with Draft or Sent and its Rev, and **Job** and **Preview PDF** / **PDF** buttons. Then, once sent, the card saying when and to whom Rev A went with **Email it** and **Edit (new revision)**, and the Emails card (opened, links). Then Details (title, date, **Licence on the report** for the preparer, **Template**); **Sections** (add from suggestions: the business's used titles, then Attendance, Scope, Findings, Recommendations, Limitations, or a blank one; move up, remove, Save sections; empty ones are dropped); **Items** (numbered, with the severity tag, location, notes and photo thumbnails; move up; tap to change); **Quote the fixes**; **Sent versions** (each Rev with its PDF); **Send report** / **Send Rev B** (sticky at the bottom on phones, like Send quote); **Delete report**.
- **The PDF** (`/reports/<report>/pdf`, `…/pdf/rev/A` for a sent version): the pages inside Grid with Download, like a quote's.
- **An item** (a sheet): Title chips and box (Save to the Titles list), Severity chips (None or a tag), Building and level (jobs with more than one area), Room with suggestions, Notes, Photos (Pick photos from the job's, numbered in the order tapped, or Take a photo), and Take this item off the report.

## The PDF

- Document type **`reports.report`** in Settings › Document templates (`doc/`). Elements: Grid's **Document header** (the heading), **Job and client**, **Sections**, **Standards** (prints nothing without a Standards Block), **Items table** (number, title, severity, where) and **Items** (layout: one after another, kept together, or each on its own page; photos per row 1–4; photo height; severity, where, notes, Standards and captions each on or off). Severity tags print in fixed colours that suit paper (`SEVERITY_PRINT`).
- Starters: **Defect report** (the default: Sections, then each item with big photos kept together), **Inspection report** (a summary table, then the items) and **Photo report** (mostly photos).
- Placeholders: report number, revision, title, date, item count, prepared by (name, email, licence), job (name, number, address) and client.
- A draft's preview is drawn fresh, marked DRAFT. A sent version's PDF is kept (`ReportRevision.pdfFileId`) and never drawn again; its data is kept in `snapshot` without the photos' pictures, so it can be drawn again if the file goes missing.

## Sending

- **Send report** (`reports.issue`): **Email it** (to the client's address to start with, a message, the PDF attached; the `reports.sentEmail` template in Settings › Email templates; email tracking) or **I'll send it** (marks it sent and keeps the PDF). If the email fails nothing changes. Needs a Section or an item.
- Sending freezes the next revision (`ReportRevision`: snapshot, kept PDF, template version, how, to, who, when), sets the report Sent, and says `reports.issued`, so the Checklist adds its items.
- **Edit (new revision)** (`reports.edit`) makes it a draft again; it goes out as Rev B. Sent versions stay as they were.
- **Email it** on a sent report emails the last version again.
- **Attach to invoices**: each sent report's latest version is offered on an invoice's Attachments card (`jobAttachables`, "Reports").

## Placeholders

Decided and built 11 Dec 2026, for repeat text: type `I attended {site} today and witnessed a leaking water mains meter.` and the report says "I attended 20 Thomas Drive, Sunshine West today and witnessed…". They work in the report's **title**, **Section titles and messages**, and each **item's title and notes**.

- The words keep `{site}` while you write; they're filled when the PDF is drawn and frozen into the sent version (`buildDocData` in `pdf.ts`), and in the quote lines and Checklist lines made from the items. The screen shows the filled words wherever it's not being edited.
- **Insert** next to Message and Notes lists them all, with search and what each says on this report ("Here: Sunshine West"); tapping one puts it at the cursor. A **Shows as** line under any box with a `{` shows the words filled in.
- Same engine as Document templates: `{client_first_name|there}` for when it's empty, `{date|date:"d/MM/yyyy"}`, `|upper`, `|lower`, `|title`. Empty ones show nothing. One Grid doesn't know (a typo, `{sitee}`) stays as typed so it's seen, and Shows as warns about it.
- Item ones (`{room}`, `{severity}`…) only work in an item; in a Section they show nothing, and Shows as says so.
- The list and the filling live in `blocks/reports/text-placeholders.ts` (pure, tested).

| Group | Placeholders |
|---|---|
| Site | `{site}` (street and suburb), `{site_address}` (the full address), `{street}`, `{suburb}`, `{state}`, `{postcode}`, `{site_name}` |
| Job and report | `{job}`, `{job_number}`, `{report_number}`, `{report_title}`, `{date}` (the report's date, 10 Dec 2026), `{date_long}` (Thursday 10 December 2026), `{day}` (Thursday), `{today}`, `{item_count}`, `{items_list}` (1. … one per line) |
| Client | `{client}`, `{client_first_name}`, `{client_business}`, `{client_or_business}`, `{client_phone}`, `{client_email}`, `{client_address}` |
| You and your business | `{me}` (who prepared it), `{my_first_name}`, `{my_licence}` (the licence picked for the report), `{company}`, `{company_phone}`, `{company_email}`, `{company_abn}`, `{company_licence}` |
| This item | `{item_number}`, `{item_title}`, `{severity}`, `{location}` (level · room), `{building}`, `{level}`, `{room}`, `{photo_count}` |

These are the report's own words. The PDF's layout has its own placeholders (`{report_number}`, `{prepared_by_name}`…) in Settings › Document templates.

## Quote from a report

**Make a quote** lists the items (all ticked), each with an **Optional extra** switch (off: a fixed line), and **Put the severity in each line** (on when any item has a tag). Each picked item becomes a line: qty 1, each, $0, the business's default tax code, for the costs to be filled in on the quote.

A job has one main quote and its Variations (`docs/stage-2-projects.md` "Job first, then quote"), so:

| The job's quote | What happens |
|---|---|
| None yet | A new quote on the job, "Fixes – <report title>" |
| A draft | The lines are added to the end of it |
| Sent or accepted | A **Variation** of it on the same job (Q-1040-V1), decided 11 Dec 2026 (`docs/quotations-block.md` §5a) |

The report lists the quotes made from it (`ReportQuote`). Quotes' history shows "Lines added: From report R-1001: 2 lines to price". Reports doesn't depend on Quotes: it asks through the core **`quoteFromLines`** hook (`blocks/quotes/from-lines.ts`), and the Quote the fixes card only shows when Quotes is on and the person has `quotes.create`. It works on drafts and issued reports.

## Standards (the Standards Block)

Standards show only once a Block answering `standardsLookup` is on (`hasStandardsLibrary`): the report's Standards card, each item's Standards and the PDF's Standards. The **Standards Block** (`docs/standards-block.md`, built 11 Dec 2026) answers it.

- **Search Standards** on a report or an item searches the clause index (`GET /api/reports/standards/search?text=&job=`, every Block answering the hook): the job's editions first ("This job"), then Current, superseded ones tagged. Tapping a clause copies it onto the report: `ReportStandardRef` keeps `bookTitle`, `code`, `version`, `clause`, `clauseHeading`, `sourceBlockId` ("standards") and `sourceReference` (the clause id), so the report reads the same if the book changes or goes. It shows **Open in Standards** (`hook.open`). **Type one in** adds one by hand.
- Settings › Reports' **Standards books** moved into Standards at start-up as each business's books (`booksToMove`, `markBooksMoved`; `ReportStandard.sourceReference` is the new book). Settings › Reports points to Standards now. References made from those old books keep their `standardId` and still read as before.
- `extract` stays empty: no words from a Standard go on a report.

## Numbers and deleting

- Reports are numbered **R-1001** up per business and never reused (`NumberFloor` series `report`).
- **Delete report** (`reports.delete`, Owners and Admins) sends it to Settings › Recently deleted; Put back is Admin-only and needs the job. The clean-up removes it for good (`deleted-report`).
- A job with a report isn't empty, so it can't be deleted (`inUse`). Items move with their floor (`jobAreaMove`).

## Permissions

`reports.view` (Foreman, Employee, Viewer), `reports.edit` (Foreman, Employee), `reports.issue` (send; Foreman), `reports.delete` and `reports.settings` (Owners and Admins).

## Tables

`Report`, `ReportSection`, `ReportItem`, `ReportItemPhoto` (job photos by id, in order), `ReportStandardRef`, `ReportTitle`, `ReportSeverity`, `ReportStandard`, `ReportSettings`, `ReportQuote`, `ReportRevision` (sent versions). Migrations `20261211010604_reports` (also adds `ChecklistItem.sourceBlockId` and `sourceRef`) and `20261211034758_report_sending` (`ReportRevision`, `Report.licenceLabel`). Photos are read through Photos' `jobPhotosByIds()`.

## Build order

1. ✅ Database, Settings › Reports, permissions, the `standardsLookup` hook, the Checklist's link back (11 Dec 2026).
2. ✅ The Reports list and card on the job, the report screen with Sections and items (11 Dec 2026).
3. ✅ Quote from a report (11 Dec 2026).
4. ✅ The PDF (`reports.report`, its elements and three starters), Send with revisions, items onto the Checklist, email to client with tracking, attach to invoices, the Quote-style job card and page (11 Dec 2026).
5. ✅ Placeholders in the report's words (11 Dec 2026).
6. Add to report from the photo viewer and from several photos.
7. Plan cut-outs for pinned photos (`showPlanSpot` is already stored).
8. ✅ Its own plan: the **Standards Block**, part 1 built 11 Dec 2026 (`docs/standards-block.md`).

## Still to decide

- Ticking an item's Checklist line marking the item fixed, for a "rectified" report with after photos.
- Whether the Wallet licence number prints on the heading by default (`Report.licenceId` is stored).
- Standards library: how books get in, and whether a book belongs to a person or the business.
