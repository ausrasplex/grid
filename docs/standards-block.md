# Standards Block

The Standards books you and your business own (AS/NZS 3000:2018 Wiring Rules…), each edition its own book, with a **clause index** you build, **Standards Notes** in your own words linked to clauses, and the **edition of each Standard a job is built to**. Reports search it to add references, and quote, Kit and invoice lines and job Checklist items can carry a clause (Part 5). Optional, from the Store. Planned and agreed 11 Dec 2026 (Claude project doc `blocks/standards-plan.md`).

## Why it's an index, not the books

Bought Australian Standards (Intertek Inform, was SAI Global) are DRM-locked PDFs: one user on one device, two prints, no copy and paste, and they won't open in a browser. So Grid **never holds or shows a bought Standard's words**. A book in Grid is its details plus the clause numbers and headings you type in, with the page in your own copy so you can find it quickly. Unlocked PDFs (Service & Installation Rules, regulations, NZ standards) can be uploaded and read in Grid (Part 2); searching their words comes in Part 3.

## Decisions (11 Dec 2026)

| Question | Decision |
|---|---|
| How clauses get in | Typed as you use them; unlocked PDFs uploaded and read in Part 2. No CSV import, no indexes shared across the server. |
| Whose books | **Both**: my own books (`ownerId`, tied to the person like the Wallet, follow them between businesses) and the business's (`companyId`, the whole team sees them). |
| Sharing my own book | **Share with the business** switch on each of my books (`StandardsBookShare`, per business), off to start. Shared: the team sees and searches it, read only; only the owner changes it. Switching it off, or the owner leaving (`companies.member.removed`, and every read checks they're still an active member), takes it away. Notes, jobs and reports keep what they copied. Hidden while solo. |
| On a report sent to a client | Code, version, clause and heading: *AS/NZS 3000:2018 Cl 3.7.2 – Protection against overload*. No quoted words. |
| Editions | **Each edition is its own book.** Amendments listed on it ("Amdt 3 (2023) – Smoke alarms"). An older edition is marked **Superseded by** the newer one (`supersededById`) and kept for old jobs. **Current** = not superseded, set by hand, never worked out from the year: one Standard's current edition can be older than another's (3008.1.1:2017 alongside 3000:2018). |
| A job's editions | **One per Standard** (`StandardsJobEdition`, by code): Job settings › Standards editions. Search from that job's reports offers those editions first ("This job"). Not set: the Current one. Only Standards with more than one edition need a choice, so the card shows only then. |
| Notes | **Standards Notes**, separate from books: a title and your words, **mine** (only I see it) or **the business's** (the team sees it; `standards.notes.share` to write). A Note links to clauses in any books and editions, so old and new editions share one Note. |
| A Note's links | Each link **keeps a copy** of the clause and book (book title, code, version, kind, number, heading), like a report's reference. If the book stops being shared or is removed, the Note reads the same with "Book not in Grid for you" under it; only the link into the book goes. Changing a clause's number or heading brings its links' copies up to date while the book's there. A business Note can link to a clause in someone's shared book (not their unshared one). |
| Link the new edition | On a Note, a link whose book is superseded by one you can see offers the same number in the newer book: "New edition: AS/NZS 3000:2018 has Cl 3.7.2 too. Check it's the same thing." with **Link it**, or "Add it there" when the newer index doesn't have it. Numbers often move, so it's never automatic. |
| Unlocked PDFs | Only in Standards, kept apart from Documents (Part 2). |
| Starter list | None. You add the books you own. |
| Offline | Clause indexes and Notes kept on the phone; unlocked PDFs when you choose (Part 4). |
| Used in | Reports (Part 1), Jump to search (Part 3), quote lines and Variations, Kit lines, invoice lines and job Checklist items (Part 5, built before Part 4). |

## What Part 1 built (11 Dec 2026)

**Pages**

- `/standards` (sidebar, "Standards"): search at the top; **Books** (My books, Shared with the team, The business's books, Superseded tucked behind "Show superseded editions") or **Notes** (`/standards/notes`). **Add book** / **New Note** in the header.
- **Add a book**: whose (My own, or The business's for `standards.books.manage`), "Standard and edition" typed as `AS/NZS 3000:2018` (split at the colon), title, amendments, where the copy is, and "Replaces an older edition?" when you have a Current one of the same code.
- `/standards/book/<id>`: Details (edition with Current/Superseded, whose, amendments, where the copy is), Sharing (my own books, teams only), Editions ("This edition is Current / Superseded by…", the other editions), **Clauses** as a tree from the numbering (3 → 3.7 → 3.7.2), and Remove book. **Add a clause** takes one line as it reads in the book (`3.7.2 Protection against overload`, `Table 3.1 Minimum size of conductors`, `Appendix B Circuit arrangements`, `Cl 2.6.3 – RCDs`) plus the page, and stays ready for the next. Tap a clause to change its kind, number, heading, page and "Changed in", or remove it.
- `/standards/clause/<id>`: the page in your copy, edition, where the copy is; its Notes with **New Note** (linked straight away) and **Add to a Note**; **Other editions** with the same number.
- `/standards/note/<id>`: the words (Change), its clauses with the copied details, Link the new edition, **Link a clause** by search, Delete Note.
- Job settings › **Standards editions** (`job.settings` panel).

**Search (Part 1, widened in Part 3):** a clause number matches from its start ("3.7" finds 3.7 and 3.7.2), an exact number first; words match headings; a code or title word narrows the books ("3000 3.7.2"). Then the job's editions, then Current, then superseded. Full-text search, the PDFs and Jump to search are Part 3.

**Reports:** the Block answers the core **`standardsLookup`** hook (`search(ctx, text, { projectId })`, `open(reference)` → `/standards/clause/<id>`). A report's and an item's Standards now have **Search Standards** (the job's editions first, "This job" and "Superseded" tags) and **Type one in**; a picked clause is copied onto the report (`ReportStandardRef` with `sourceBlockId` "standards" and `sourceReference` the clause id) and shows **Open in Standards**. Settings › Reports' Standards books **moved in at start-up** as each business's books (`booksToMove`/`markBooksMoved` in Reports, `moveInBusinessBooks` here, `apps/web/src/instrumentation.ts`); Settings › Reports now points to Standards.

**Tables:** `StandardsBook`, `StandardsBookShare`, `StandardsClause` (`sortKey` so 2.6.3 < 2.10 < 10), `StandardsNote`, `StandardsNoteLink`, `StandardsJobEdition`. `blocks/standards/clause-text.ts` (pure, tested) splits, sorts and labels clauses.

**Permissions:** `standards.view` (everyone; your own books and Notes need only this), `standards.books.manage` (Owners, Admins, Foremen), `standards.notes.share` (and Employees). A job's editions need `projects.edit`. Every change is audited; your own books' and Notes' changes carry no business.

## What Part 2 built (12 Dec 2026): unlocked PDFs

- A book's page has a **PDF** card (whoever can change the book): **Add an unlocked PDF** (my own book's is my own upload, `/api/files?for=me`; a business book's is the business's), then Open PDF, **Check N clauses found**, Replace and Remove PDF. One PDF per book; replacing it reads the new one, and the clauses stay.
- Grid reads it once in the background (`standards.readPdf`, `blocks/standards/pdfs.ts`): each page's text into `StandardsPdfPage` (with a `tsvector` ready for Part 3's search), the word boxes for find on page and the page pictures (at Settings › Plans & PDFs' documents sharpness) into the cache (`<files>/.cache/standards/<book>`, read again if it's cleared). While it reads, the card says so and looks again every few seconds.
- **Locked PDFs**: a PDF pdftotext can't open (DRM, a password: "Incorrect password", "security handler"…), or one that opens with no words and pdfinfo says is encrypted, is marked **LOCKED**: "This PDF is locked (DRM or a password), so Grid can't read it. Bought Standards are locked to your own computer…". A PDF with no words that isn't locked is a scan (**NO_TEXT**: OCR comes later). Anything else is **FAILED** with Read again.
- **Clauses found** (`blocks/standards/guess.ts`, pure and tested): the words become lines; a line starting with a number (`3.7.2 Protection against overload`), `Table 3.1`, `Figure 2.4` or `Appendix B` and then a heading is a clause. A contents line (dot leaders and a page number) gives the **printed page**; the same number found later as a heading gives the **PDF page**. Body text isn't taken: headings start with a capital, are mostly letters, aren't a sentence carrying on, and a top number over 60 ("1000 V", "2018 Edition") isn't a clause.
- `/standards/book/<id>/pdf/check`: the clauses found, new ones ticked, with a filter, Tick all shown and Untick all shown, and the ones already in the index behind "Show N already in the index". **Add N clauses** adds the new ones with both pages; ticked ones already in the index get their PDF page (and printed page if empty).
- `/standards/book/<id>/pdf[/<page>]`: the PDF in Grid's page viewer, opening at a page, with find on page. A clause has `pdfPage`: its row says "PDF page 5", its sheet has **Open in the PDF** and "Page in the PDF in Grid", and the clause's page has **Open in the PDF**.
- The PDF can be downloaded by anyone who can see the book (`fileAccess`). Removing a book or its PDF marks the file for the clean-up and drops the cached pages.
- The shared page viewer now leaves room for the top bar and its own toolbar when it jumps to a page (`scroll-mt-36`), so the top of the page shows on phones (Documents too).

## What Part 3 built (12 Dec 2026): search

- **`/standards`'s search box** finds three things at once (`GET /api/standards/search/all`, `blocks/standards/search.ts`), and the Books/Notes lists step aside while you search:
  - **Clauses**: a number matches from its start (3.7 finds 3.7 and 3.7.2; an exact number first), words match headings, a code or title word narrows the books ("3000 3.7.2"). The job's editions first when asked from a job, then Current, then superseded (tagged).
  - **Notes**: every word in the title, the words, or a linked clause's number, heading or code; with a bit of the words around the match.
  - **Inside PDFs**: the words in unlocked PDFs by PostgreSQL full-text (stems, so "meters" finds "meter"; "phrases in quotes"; -word leaves out), best pages first, with the words around the match marked. Each page is labelled with **the clause the match sits under**: the heading above the first match on that page (from the word boxes, `headingAtMatch`), or the clause carried over from the page before; appendices count, tables and figures sit inside. A **contents page** (three or more dot-leader lines) is labelled Contents and goes last. Tapping one opens the PDF at that page with the words marked (`/standards/book/<id>/pdf/<page>/<words>`).
- **Jump to search** shows a Standards group: the best few clauses, Notes and PDF pages (not contents pages). This is the new core **`jumpSearch`** hook (`{ title, search(ctx, text) }` returning `JumpResult`s with an icon, title, meta and link): the job search (`GET /api/projects/search`) asks every Block the business has on and returns them as `more`, each under its own heading after jobs and sites. One Block failing doesn't stop the rest.
- Reports' Search Standards still lists clauses only (a reference is a clause).

## What Part 5 built (12 Dec 2026): Standards on lines and the Checklist

Decided with the owner 12 Dec 2026, and built before Part 4 (offline).

- **Add a Standard** on **quote lines (Variations too), Kit lines and invoice lines**, and **Link a Standard** on a job's **Checklist items** (in Edit). Only shows while a Standards library Block is on (`hasStandardsLibrary(ctx)` in `@grid/core`). One shared picker in `@grid/ui` (`StandardsPicker`, `LineStandards`) searches through `GET /api/lookup/standards?text=&job=`, which asks every switched-on Block answering `standardsLookup` (the job's editions first, already-picked ones greyed).
- **How it shows:** its own small line under the description, **"As per AS/NZS 3000:2018 Cl 3.7.2"** (a table keeps its word: "Table 3.1"), with × to remove it. The description is never changed. On the quote screen, the client's online quote, the quote PDF, the Kit screen (under the line's name), the invoice and its PDF, and under Checklist items.
- **What's kept:** a `standards` JSON list on `QuoteLine`, `KitLine`, `InvoiceLine` and `ChecklistItem`, each entry a copy of the clause's details (`sourceBlockId`, `sourceReference`, code, version, book title, clause, heading), like Notes' copied links: it reads the same if the book changes, stops being shared or goes. Tidied by `readLineStandards()` (the same clause once, up to 20 a line).
- **They follow the work:** a Kit's line Standards come with it every time it's added to a quote (and a Kit shown as one line on the PDF lists its lines' Standards under it); sent quote versions keep them as text and as links (`standards`, `standardRefs` in the snapshot), so an invoice made from accepted quotes keeps them; Void and redo and Duplicate copy them; **Make a quote** from a report puts an item's library clauses under its line (typed-in references stay on the report), through the core `quoteFromLines` hook's new `standards` on each line.
- **Used on** on a clause's page (`/standards/clause/<id>`): everything active that points to that clause, grouped **Reports, Quotes and invoices, Kits, Checklists**, each with a status tag, tap to open. Through the new core hook **`standardsUsedOn`** `(ctx, sourceBlockId, references) → StandardUse[]` (`{ group, title, meta, href, badge }`); each Block answers for its own things (`standards-used.ts` in quotes, invoices, kits, checklists, reports). Only things on jobs you can see (`activeVisibleJobs`/`canSeeJob` in projects), and only **active** ones:
  - **Reports:** not deleted, on active jobs (drafts and sent).
  - **Quotes and Variations:** drafts, sent and accepted, on active jobs.
  - **Invoices:** drafts and not paid in full (waiting, sent, part paid); the job may be finished, as that's when invoices are made.
  - **Kits:** saved (not deleted).
  - **Checklists:** items not yet ticked, on active jobs.
  It lists this clause in this edition only; the same number in another edition has its own page (Other editions links there).
- Permissions: the line's own (editing a quote, Kit, invoice or Checklist); Used on shows a group only to people who can see that Block's things (`quotes.view`, `invoices.view`, `kits.view`, `reports.view`).

## Build order

1. ✅ Books (mine, shared, the business's), editions, amendments, Current and Superseded; typing clauses; Standards Notes with copied links; a job's edition per Standard; `/standards`; `standardsLookup`; Settings › Reports' books moved in (11 Dec 2026).
2. ✅ Unlocked PDFs: upload, guessed clause numbers and headings to check, the viewer at the clause's page, locked PDFs told apart (12 Dec 2026).
3. ✅ Search: clauses, Notes and the words inside PDFs from one box, with the clause each PDF match sits under; Standards in Jump to search through the new `jumpSearch` hook (12 Dec 2026).
4. Offline on the phone (next for Standards).
5. ✅ Quote lines and Variations, Kit lines and invoice lines ("As per AS/NZS 3000:2018 Cl 3.7.2"), Checklist items linked to a clause, and the clause's Used on (12 Dec 2026, built before 4).
