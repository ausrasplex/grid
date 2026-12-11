# Standards Block

The Standards books you and your business own (AS/NZS 3000:2018 Wiring Rules…), each edition its own book, with a **clause index** you build, **Standards Notes** in your own words linked to clauses, and the **edition of each Standard a job is built to**. Reports search it to add references; quote lines and the Checklist will too (Part 5). Optional, from the Store. Planned and agreed 11 Dec 2026 (Claude project doc `blocks/standards-plan.md`).

## Why it's an index, not the books

Bought Australian Standards (Intertek Inform, was SAI Global) are DRM-locked PDFs: one user on one device, two prints, no copy and paste, and they won't open in a browser. So Grid **never holds or shows a bought Standard's words**. A book in Grid is its details plus the clause numbers and headings you type in, with the page in your own copy so you can find it quickly. Unlocked PDFs (Service & Installation Rules, regulations, NZ standards) will be uploadable and fully searchable in Part 2.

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
| Used in | Reports (Part 1), Jump to search (Part 3), quote lines and Variations, job Checklist items (Part 5). |

## What Part 1 built (11 Dec 2026)

**Pages**

- `/standards` (sidebar, "Standards"): search at the top; **Books** (My books, Shared with the team, The business's books, Superseded tucked behind "Show superseded editions") or **Notes** (`/standards/notes`). **Add book** / **New Note** in the header.
- **Add a book**: whose (My own, or The business's for `standards.books.manage`), "Standard and edition" typed as `AS/NZS 3000:2018` (split at the colon), title, amendments, where the copy is, and "Replaces an older edition?" when you have a Current one of the same code.
- `/standards/book/<id>`: Details (edition with Current/Superseded, whose, amendments, where the copy is), Sharing (my own books, teams only), Editions ("This edition is Current / Superseded by…", the other editions), **Clauses** as a tree from the numbering (3 → 3.7 → 3.7.2), and Remove book. **Add a clause** takes one line as it reads in the book (`3.7.2 Protection against overload`, `Table 3.1 Minimum size of conductors`, `Appendix B Circuit arrangements`, `Cl 2.6.3 – RCDs`) plus the page, and stays ready for the next. Tap a clause to change its kind, number, heading, page and "Changed in", or remove it.
- `/standards/clause/<id>`: the page in your copy, edition, where the copy is; its Notes with **New Note** (linked straight away) and **Add to a Note**; **Other editions** with the same number.
- `/standards/note/<id>`: the words (Change), its clauses with the copied details, Link the new edition, **Link a clause** by search, Delete Note.
- Job settings › **Standards editions** (`job.settings` panel).

**Search (Part 1):** a clause number matches from its start ("3.7" finds 3.7 and 3.7.2), an exact number first; words match headings; a code or title word narrows the books ("3000 3.7.2"). Then the job's editions, then Current, then superseded. Full-text search, the PDFs and Jump to search are Part 3.

**Reports:** the Block answers the core **`standardsLookup`** hook (`search(ctx, text, { projectId })`, `open(reference)` → `/standards/clause/<id>`). A report's and an item's Standards now have **Search Standards** (the job's editions first, "This job" and "Superseded" tags) and **Type one in**; a picked clause is copied onto the report (`ReportStandardRef` with `sourceBlockId` "standards" and `sourceReference` the clause id) and shows **Open in Standards**. Settings › Reports' Standards books **moved in at start-up** as each business's books (`booksToMove`/`markBooksMoved` in Reports, `moveInBusinessBooks` here, `apps/web/src/instrumentation.ts`); Settings › Reports now points to Standards.

**Tables:** `StandardsBook`, `StandardsBookShare`, `StandardsClause` (`sortKey` so 2.6.3 < 2.10 < 10), `StandardsNote`, `StandardsNoteLink`, `StandardsJobEdition`. `blocks/standards/clause-text.ts` (pure, tested) splits, sorts and labels clauses.

**Permissions:** `standards.view` (everyone; your own books and Notes need only this), `standards.books.manage` (Owners, Admins, Foremen), `standards.notes.share` (and Employees). A job's editions need `projects.edit`. Every change is audited; your own books' and Notes' changes carry no business.

## Build order

1. ✅ Books (mine, shared, the business's), editions, amendments, Current and Superseded; typing clauses; Standards Notes with copied links; a job's edition per Standard; `/standards`; `standardsLookup`; Settings › Reports' books moved in (11 Dec 2026).
2. Unlocked PDFs: upload, guessed clause numbers and headings to check (like Plans' sheet review), the viewer at the clause's page. Standards only.
3. Search: full text including the PDFs, the job's editions first, a Jump to search provider.
4. Offline on the phone.
5. Quote lines and Variations ("as per AS/NZS 3000:2018 Cl 3.7.2"), Checklist items linked to a clause.
