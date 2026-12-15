# Quotations block: agreed design

Status: **3a built** (November 2026): tax & currency settings, clients, price list, quick quote on the phone, PDF with your branding, send by email or by hand, revisions (Rev A, B…), accept → job (since Dec 2026 the job comes first: every quote is on a job, see `stage-2-projects.md` "Job first, then quote"), decline, withdraw. **3b built** (November 2026): customer link, one-time code, drawn/typed signature, chosen extras, sealed signed PDF with a certificate page, verify page, decline online. Block id `quotes`, depends on `projects`, `templates` and `signatures`.

### What 3a built (and decided)

- **Money** is whole cents in `blocks/quotes/money.ts` (`calculate`, `groupBySection`, `formatMoney`), unit-tested and shared by the server and the editor for live totals. Quantities to 3 decimals. Tax rounding per line or per total (setting). Price list prices are always ex tax; picking one on a quote typed incl. tax converts it.
- **Statuses now:** `DRAFT → SENT → ACCEPTED | DECLINED | WITHDRAWN` (`EXPIRED` is stored-ready; the list flags "Past valid date"). Foreman review (`SUBMITTED`…) waits for teams.
- **Revisions:** sending freezes the quote into a `QuoteRevision` with a JSON snapshot (lines, client, totals, tax settings, ABN, who prepared it) and its PDF (`StoredFile`, block `quotes`). The PDF is only ever rendered from the snapshot, so later changes to settings or branding never change a sent quote. **Edit** on a sent quote reopens it as a draft; the next send is Rev B.
- **Sending:** "Email it" (needs Settings › Email; PDF attached, Reply-To is the person who sent it) or "I'll send it" (marks sent; download the PDF). A draft's PDF preview carries a DRAFT watermark.
- **Accepted** is recorded by staff ("Customer accepted", with how). Since Dec 2026 every quote is already on a job (`stage-2-projects.md` "Job first, then quote"), so accepting turns that job from New or Quoted to Active; only an old quote with no job still gets one made. The job page shows its quotes on the **Quote card** (panel `job.money`, after the job's link cards), with **+** for New quote and Attach a quote PDF.
- **Costs and margin** only reach people with `quotes.costs.view` (stripped server-side). Repeated taps on the same price-list item add to its quantity.
- **Sections** group lines on screen and on the PDF in the order each section first appears ("Other" for lines without one). Optional extras are listed separately and are never in the total.
- **Permissions:** `quotes.view`, `.create`, `.send`, `.costs.view`, `.pricebook.manage`, `.clients.manage`, `.settings.manage`. Owner has all; Foreman gets view/create for now.
- **Pages:** `/quotes` (list), `/quotes/new[/<jobId>]`, `/quotes/<id>`, `/quotes/price-list`, `/quotes/settings`. Clients are the shared list at `/clients` (`/quotes/clients` forwards there). API at `/api/quotes/...` (see `routes.ts`).
Requires: `templates` (core block, PDFs and online quote view). Uses (when on): `projects` (accepted quotes create/join projects), plans + markups + measurement (take-offs), `variations` (accepted quote is the baseline), `documents` (attachments), stage 6 email/notifications.
Suggested placement: after stage 4 (markups), so take-offs work; quick quotes don't need plans and can ship earlier.

### What 3b built (and decided)

- **`signatures` core block** (required): `SignRequest` (one per sent revision with a link) and `SignatureEvent` (append-only trail with IP and device). It owns the link token (stored hashed, plus encrypted so the business can copy it again), one-time codes (6 digits, 10 minutes, 5 tries, 5 codes an hour), sealing (`seal.ts`: PAdES `ETSI.CAdES.detached` with node-forge + @signpdf; a self-signed "Grid document seal" certificate made on first use, kept in `ServerSetting` "signing" encrypted with `APP_ENCRYPTION_KEY`), the certificate page component and `/verify`.
- **Public pages and API** are a new core extension point: a block's `publicRoutes` (manifest, at `/api/public/<block>/...`) and `publicPages` (ui export, at `/p/<block>/...`). No session is read. `/q/<token>` and `/verify/<code>` are rewrites. Public pages use the light "paper" theme, are never indexed and send no referrer.
- **Sending** makes the link when online acceptance is on (Settings › Tax & currency › Accepting online), email is set up and there's an address for codes: the address it was emailed to, or the client's email when you send it yourself (then copy the link from the quote). Sending a new revision, recording an answer, reopening or withdrawing stops older links working.
- **The customer page** shows the sent revision (never live data), lets them tick optional extras (live total), then: email me a code → enter it → name (and position/business) → draw or type a signature (Caveat font) → two consent ticks with the terms shown → **Sign and accept**. Or **Decline** with an optional reason.
- **On signing:** the signed PDF is the revision re-rendered with the acceptance box (signature image, name, time, chosen extras included in the total) plus the signing certificate page, then sealed. Stored in `SignRequest.signedPdfFileId`; `signedSha256` is what `/verify` compares. The quote becomes `ACCEPTED` (`acceptedHow` `SIGNED_ONLINE`, `acceptedOptions`), the job is made (acting as whoever sent the quote; a failure is noted on the quote but never loses the signature), the customer gets the signed PDF, and whoever sent the quote gets an email with it.
- **Business side:** "Viewed" badge once opened, Copy link, Signed PDF button, verify code, agreed total with extras. "Customer accepted/declined" became **Record acceptance / Record decline** for answers given another way.
- **Verify page** shows only match / no match and the signing date; uploading a PDF compares its SHA-256 (the file isn't kept).
- **Not yet (later phases):** signing in person on the tradie's device, several signers, purchase order numbers, questions from the customer page, reminders, SMS codes, uploading evidence with a recorded acceptance, a company's own sealing certificate, RFC 3161 timestamps.

## Decisions

- **Estimator is a built-in role**, alongside Owner, Foreman, Employee and Viewer (§9).
- **Tax is configurable per company** (name, rates, inclusive/exclusive, registration label, currency); nothing is hard-coded to GST (§3a).
- **Both kinds of client:** builders (multi-level commercial jobs, plan take-offs) **and** homeowners/small jobs (fast mobile quotes). Two creation modes, one quote model (§3).
- **Foremen can draft quotes on site.** They submit for review; an Owner or Estimator reviews, can edit, and is the one who sends (§4).

## Who sees pricing

- Financial block: **hidden from everyone by default** except Owners and the optional **Estimator** role.
- Foremen see only quotes they drafted, and only the fields the company allows (cost/margin hidden from them by default).
- Pricing never flows up or down the contract chain except to the party being quoted.

- **Quote from a floor (decided Nov 2026):** **Add quote** on an empty building or floor opens `/quotes/new/at/<site>/<building>[/<level>]`. The quote keeps `siteId`, `buildingId` and `levelId` (site address filled in), and when it is accepted the job is made on that site covering that floor (or the whole building), instead of from the address. If the floor has since been deleted, the job covers the whole building; if the building or site has gone, the job is made from the address as usual.

- **New quote: pick the site, building and floor (decided Nov 2026):** besides typing an address, New quote has a **Site** picker (search your active sites), then **Building** (when there's more than one) and **Floor** (or Whole building). Picking a site fills in the address. The quote keeps the place, and accepting it makes the job there (as for Add quote on an empty floor). Not shown for a quote on an existing job, or without `sites.view`. **Upload a quote** has the same picker. The picker is `PlacePicker` in `@grid/block-sites/components`.
- **Quotes made outside Grid (decided Nov 2026):** **Upload a quote** on the Quotes list (`/quotes/upload`), or **Attach a quote PDF** in the **+** menu on a job's Quote card while it has no live main quote (`/quotes/upload/<job>`; it was a full-width button above Finish job until Dec 2026). You attach the PDF (`/api/files`, attached to block `quotes`) and give what Grid needs: what it's for, the number on it (blank takes the next Q-number; the file name is used when it looks like one), client, total incl. tax (`Quote.uploadedTotal`), site address, date sent, and whether it's waiting or already accepted (attaching to a job defaults to accepted). It has no lines or revisions and can't be sent or edited in Grid; its page shows the PDF, the details and Record acceptance / decline / Withdraw. Uploaded from the Quotes list, its job is made straight away, like any quote; uploading moves the job to Quoted, or Active when it's already accepted. Listed with the others, marked "PDF".

## 1. Clients

- **One list for jobs and quotes (decided Nov 2026).** Clients live in the core `clients` Block (`/clients`, Settings › Clients, API `/api/clients`), not in Quotes, so they work with Quotes switched off. A job's **Client** and a quote's **Client** pick from the same list (or add to it on the spot). Starting a quote from a job starts with the job's client; an accepted quote's client goes on the job it makes. Screens always say "client", never "customer".
- Permissions: `clients.view`, `clients.add`, `clients.edit` (Foreman gets all three), `clients.manage` (Owner). `quotes.clients.manage` became `clients.manage`; the migration carried custom roles over.
  - **Change client details is its own permission (decided Nov 2026):** `clients.edit` changes a client's or business's details (and lets an import Update matches), so a Foreman who adds or imports clients can also correct them. `clients.manage` keeps the bigger things: **removing** clients and businesses, **exporting** the whole list and **Share our business card**. Custom roles that had `clients.manage` were given `clients.edit` too (migration `client_edit`).
- **Capital first letters (decided Nov 2026, UI Tweaks):** a client's name and contact person, a client business's name and your own business's name are saved with a capital at the start of each word ("john smith" → "John Smith"), from the forms (fixed as you leave the box), the import and vCards alike. Capitals already typed are kept ("McDonald", "ABC Electrical"); after an apostrophe isn't a new word ("O'brien": type the B). See "Addresses" in `stage-2-projects.md` for addresses.
- Removing a client takes them off the list only: jobs and quotes that name them keep their details.
- A quote goes to a **client**: a company already on the app (e.g. a builder) or an external contact (homeowner, property manager, strata).
- Client record: name, contacts, billing/site addresses, ABN (business clients), default terms, quote history, win rate.
- **Clients and businesses (decided and built Nov 2026).** A client can be a **person at a business**: Sam Lee, Project Manager at Honeywell, and Alex Ng, Service Technician at Honeywell, each get their own quotes.
  - `ClientBusiness` (core `clients` Block) holds what's the same for everyone there: name, ABN, main email and phone, office address, notes. `Client` gains `businessId` and `role`. Clients with no business (homeowners, older clients) work as before.
  - **Quotes and jobs still go to the person.** Lists and a job's copy of the client name show "Sam Lee, Honeywell" (`ClientRow.label`); searching jobs or quotes by "Honeywell" finds everyone's.
  - **On the quote PDF:** the person's name, then "Project Manager, Honeywell", then their own email, phone and address, the business's filling any gaps. The ABN is the business's when it has one (`quoteDetails()` in `blocks/clients/people.ts`, unit-tested). The snapshot keeps `role` and `businessName`; quotes sent before have neither.
  - **Existing clients stay as they are.** Change a client and pick a Business (or type a new one's name) to move them under it.
  - **Pages:** Settings › Clients lists businesses (with how many people) above the clients, with an Everyone / Businesses switch, **Add business** and **Add client**. A business's page (`/clients/business/<id>`) has its details, its people (**Add a person**), and everyone's jobs and quotes. The `client.page` panels get `clientIds` (one person, or everyone at the business, removed people included).
  - **Removing a business** is only allowed once nobody is left at it, so no job loses who it's for. Renaming one updates its people's jobs (`clients.renamed` for each).
  - Later: placeholders `{client_role}` and `{client_business_name}` when templates get placeholders.
- **Export and import (decided Nov 2026).** Honeywell can be in Grid two ways, and they stay apart: **a Grid business** (its own account, its staff signed in as members) and **a contact card** in someone's Clients list (JC Services' entry for Honeywell, with Steve and the others they deal with). Export and import only ever move **contact cards**: never accounts, members or permissions, so importing gives nobody access to anything. A copy is just a copy and doesn't follow later changes.
  - **The file (`blocks/clients/transfer.ts`, unit-tested):** one row per person, with their business alongside; a business with nobody added gets a row of its own. Columns: Business, Business ABN, Business phone, Business email, Business address, Business notes, Name, Role, Contact name, Phone, Email, Address, ABN, Notes. **ABN** is the person's own (homeowners and older clients with no business). Download as **Excel** (`.xlsx`, the default) or **CSV** (with a byte-order mark so Excel shows accents and symbols right). The import page also has **Empty file to fill in** (just the headings). The same layout is used every way round, so it also suits bringing clients in from other software: on import, column headings are matched loosely ("Company" or "Organisation" for Business, "Full name" for Name, "Mobile" for Phone, "E-mail" for Email, and so on), and columns Grid doesn't know are ignored.
  - **Where:** Settings › Clients › **Export & import** (a sheet with the Excel / CSV choice, Export the client list, Share our business card and Import from a file).
  - **Export**: everyone on the list, not removed ones. Needs `clients.manage`, since it's the whole list in one go, and is written to the activity log.
  - **Import** (`/clients/import`): pick a CSV or Excel file (the first sheet); it's read on the phone or computer, then Grid shows a **preview before anything is saved**. Rows with neither a name nor a business, or a bad email, are listed as skipped with the reason.
    - **Matching, so you don't get doubles:** a business matches by **ABN** first (digits only, so spaces don't matter), then by **name** (ignoring case, spacing and "Pty Ltd" / "Ltd" / "Limited"). A person matches by **email** first, then by **name within the same business**. Rows in the file that are the same business become one business.
    - **What happens to each:** new ones are **Added**. A match with nothing different needs nothing. A match with differences shows what's different, and you choose **Skip** (the default), **Update** or **Add as new**; **Update all** sets every match at once. Update only fills in what the file has: a blank cell never clears what's in Grid. A person matched by email at another business moves to the file's business when updated.
    - A **new business you skip leaves its people out** too (shown as Left out), rather than adding them with no business.
    - Adding needs `clients.add`; updating needs `clients.edit` (without it, matches can only be skipped). Everything saves in one go (all or nothing), each change in the activity log; renamed people update their jobs (`clients.renamed`).
  - **Share our business card**: **your own business** (name and ABN, phone, email and address from Settings › Branding), plus the team members you tick, in the same file, for another business to import as clients. Members' names, emails and phones only; Role is left for them to fill in (a Grid role like Foreman isn't a job title). Needs `clients.manage` and `companies.members.view`.
  - **Pictures (decided and built Nov 2026):**
    - **Business picture** (Settings › Business details, `companies.details.edit`): a square picture for your business (`Company.logoKey`). Until one is uploaded it's **made from the Branding logo** (fitted whole inside the square on white, `Company.logoFromBranding`), and a new Branding logo replaces it; once you upload your own, the Branding logo leaves it alone. Remove goes back to the one made from the logo. Businesses with a logo before this got theirs made at start-up.
    - **Changing a picture:** a small **Pencil** at the bottom right of the circle changes it (or adds one); a **Bin** at the bottom left takes it off, shown only when there's one of its own (`EditablePicture` in `@grid/ui`). On Profile the picture is centred and larger.
    - **Your team's pictures:** each person shows **their own photo, else the business picture**, else initials (Team list, the menu, Profile). A person in two businesses shows each business's picture there.
    - **Share my photo on business cards** (Settings › Profile, each person for themselves, `User.sharePhotoOnCards`): **off (Private) by default**. Share our business card includes someone's own photo only when they've switched it on; otherwise they go on the card without one, so the business that imports it shows **your business picture** for them.
    - **In the Clients list:** a client business has a **logo** (`ClientBusiness.logoKey`) and a person a **photo** (`Client.photoKey`), added in their Change form (`clients.edit`) once they're saved. A person without a photo shows **their business's logo**, then initials.
    - **Files:** all of these are square JPEGs made on the server (a logo kept whole, a photo cropped to fill), kept at `pictures/company/<id>/…` and `pictures/clients/<companyId>/…` and served by `/api/pictures/…`: a business picture to people in that business, client pictures only to that business's people who can see clients. The weekly stray-file sweep knows them.
    - **Zip (the default download):** Export and Share our business card come as a **.zip**: the spreadsheet (Excel) plus a `pictures` folder, with two more columns, **Business picture** and **Picture**, naming each row's (`pictures/siemens.jpg`). Excel and CSV are still there, without pictures. Import takes the zip whole (read on the phone or computer; the pictures are sent with the save).
    - **Importing pictures:** a new business or person gets the picture from the zip. A match gets one only when **Grid has none** (shown as "Picture: Added from the file", and Update adds it); like a blank cell never clearing, a picture in a file never replaces one already there. A picture that can't be read is left out, not a failed import.
  - **Contact files (.vcf, decided and built Nov 2026):** one person as a vCard, the file phones open straight into Contacts (`blocks/clients/vcard.ts`, unit-tested).
    - **Share my contact** (Settings › Profile, anyone in a business): your name, mobile, email, and your business's name, phone, email and address from Settings › Branding. The photo follows the business card rule: **your own only if "Share my photo on business cards" is on, otherwise the business picture.**
    - **Share contact** (a client's page, `clients.view`): their name, role, mobile, email, address and notes, their business's, and their photo (else their business's logo).
    - On a phone both open the **Share menu** with the file attached (text, WhatsApp, email, AirDrop); where there's no Share menu (most computers) it downloads (`shareFile()` in `@grid/ui`).
    - Written as **vCard 3.0** (opens on iPhone, Android, Outlook and Gmail): the photo inside it as a JPEG, an address as one line in the street part, the business's phone as a work number.
    - **Import** (`/clients/import`) takes **.vcf** too, with any number of contacts in one file: vCard 2.1 (older Android, quoted-printable), 3.0 (iPhone, with its `item1.` groups) and 4.0 (photo as a data address). Each contact becomes a row of the same table as a zip from Grid (ORG is the business, a mobile is their phone, a work number and work address go to the business, and the photo comes along), so matching, the preview and "a picture never replaces one already there" all work the same. A card that's only a business name comes in as a client by that name, with no business. A photo given as a web address isn't fetched.
  - **Linking (later, with the contract chain):** `ClientBusiness.linkedCompanyId` and `Client.linkedUserId` are stored now and empty. When multi-company jobs arrive, a contact card can be linked to the real Grid business (matched by ABN) and person (by email). Until then nothing reads them.
- **Lead source (decided and built Nov 2026).** How a client found you, for the Analytics Block's Lead sources (`blocks/analytics-block-plan.md` in the Grid project). Built in the core `clients` Block so it's collected long before Analytics exists.
  - **Asked on the client form** as "How did they find you?": a row of chips, one tap, **always optional**. Tap the chosen one again to clear it. It's never asked anywhere else and nothing needs it, so it costs no extra time.
  - **The business's own list** (`LeadSource`, Settings › Clients › **Lead sources** at `/clients/lead-sources`): starts the first time it's needed as **Google, Facebook/Instagram, Word of mouth, Referral, Van signage, Builder, Repeat client, Other**. Owners (`clients.manage`) can add, rename, **hide** and show; names are unique per business, ignoring case. Hidden ones aren't offered for new clients, but clients and jobs that already have one keep it (and saving them doesn't lose it). Nothing is deleted.
  - **Referral** (`isReferral`) also asks **Who referred them?**, picked from your clients (optional; not themselves). Choosing any other lead source clears it. Kept if the referrer is later removed from the list.
  - **On the job too:** a job uses its client's lead source unless it says otherwise. Job settings has **How this job came in** ("Same as the client (Google)" by default), for a past client who found you again another way. Stored as `Project.leadSourceId` (an id, no relation across Blocks).
  - Shown on the client's page as **Found you**, with "Referred by Sam Lee".
  - **Not yet:** the lead source in Clients export and import, and choosing the order of the list.
  - **The rest of the Analytics groundwork was already there:** addresses in parts (suburbs), `createdAt` on clients and jobs, job statuses (`QUOTING` = quoted, `ACTIVE` = won/in progress, `NOT_WON` = lost, `COMPLETED`) and `completedAt` (set on finishing, cleared on reopening). There's no separate enquiry status: a quote's job is the enquiry. *Scheduled* comes with the Scheduling Block.
- Clients on the app receive quotes in-app; external clients receive a secure link + PDF.

## 2. Price list

Called the "price book" until November 2026. The screens say **Price list** (Settings › Price list, `/quotes/price-list`; `/quotes/price-book` forwards there). The code keeps its names (`PriceItem`, `PriceBook.tsx`, the `quotes.pricebook.manage` permission), the same way the screens say "job" and the code says "project".

- **Labour rates:** standard, overtime, apprentice, after-hours call-out; per hour.
- **Materials:** cost price, supplier, unit, sell price or markup %, supplier code, brand. (Decided Nov 2026: a material item will point at a material in the core Materials list, which holds its name, brand, photo and finish; the price list keeps the money side. See `materials-block.md`.)
- **Materials straight on quotes (Dec 2026, Materials part 5 step 2):** Add a line › **Materials** picks from Materials, priced from the material's cost by the business's markup order (`materials-block.md` §8). The price list is now **Labour & set prices** (step 4): labour rates and set prices only; materials come from Materials. A draft offers **Costs have changed / Markups have changed** with a Review (step 5).
- **Favourites (Dec 2026):** a material item's star is each person's own Favourite in Materials (`materials-block.md` §7); the price list's **Star it** tick is only for labour and other non-material items, shared by the business. Pickers show a Favourites group first.
- **Brands** (built November 2026, moved to Materials the same month): each business keeps its own list of makes (Clipsal, HPM, Schneider…). They now belong to materials, not price list items: see `materials-block.md` "What part 1 built". The price list still filters by brand (through each item's material) but brands are added, renamed and removed in Settings › Materials.
- **Assemblies (kits):** built as the **Kits Block** (Nov 2026, `docs/kits-block.md`), which also added custom labour rates and markups per line and per Kit. Originally: priced bundles of materials + labour, e.g. "Double GPO installed" = GPO + mounting block + 3 m cable allowance + 0.5 h labour. Nested assemblies allowed.
- **Supplier price list import (built Dec 2026, in Materials):** CSV or Excel, columns mapped once per supplier, trade price else list price, new lines added as materials, costs live on materials and price list items follow. See `materials-block.md` §6. Still to come: quotes in Draft offering to refresh prices (sent quotes keep theirs), and markups moving off the price list (§6 "Still to decide").
- **Price history** per item, so you can see when and how costs changed.
- **Markup icons link to assemblies:** e.g. the "Double GPO" markup icon maps to the "Double GPO installed" assembly (used for take-offs, §3).

## 3. Building a quote

### One quote screen for every job (decided Nov 2026)

- **No separate modes by job size.** The planned split (Quick quote for small jobs on the phone, Estimate for larger jobs on desktop) was never built as two modes: the one quote screen already has sections, take-offs from plans, Kits and margins for every quote, small or large, on any screen.
- **"Estimate" now means a rough, non-binding price** for any size of job (the Kits Block's part 2, `kits-block.md` "Estimates"), not a quote mode. A **Quote** is a firm price the client accepts.
- Optional "good / better / best" options for homeowners stay a later idea.

### Structure

- **Sections:** e.g. Lighting, Power, Data, Switchboards, or by level.
- **Line items:** price list items, assemblies or one-off lines; quantity, unit, cost, sell, labour hours.
- **Options / alternates:** optional lines the client can tick on acceptance (e.g. "Add 6 downlights to alfresco").
- **Totals:** markup or margin per line, section or overall; discount; **tax per the company's tax settings (§3a)**; subtotals per section.
- **Materials markup (built):** a switch and a % on each quote (`Quote.materialsMarkup`, `materialsMarkupPct`), off by default, with no company-wide default. When it's on, every material line with a cost is priced at cost + the %, plus tax when the quote's prices include tax. The line's own price is ignored but kept, so switching the markup off brings it back. A material line with no cost keeps its own price, and the editor says "No cost, so not marked up". Each line is Labour, Material or Other (`QuoteLine.kind`): price list lines take their item's kind, and typed lines start as Other. The client never sees the markup, only the prices; sent revisions freeze the marked-up prices in the snapshot. Only people with `quotes.costs.view` see or change the switch and %. Everyone else sees the prices the server works out, and a new price list line they add takes its cost from the item so it can be marked up. Changing the markup is written to the activity log. The maths is `markedUpUnitCents()` in `money.ts`.
- **Adding lines (built):** a **+** at the top right of Prices opens "Add a line": **Price list** or **Custom line**.
- **Swiping a line (built, decided Nov 2026):** on a draft, swipe a line left or right and let go past the mark (a third of the width, at most 160 px) to act on it; tapping still opens it, and up/down still scrolls. What each direction does is **each person's own setting**, in **Settings › You › Quote screen** (`/quotes/me`; the menu item is the Quotes Block's, so it comes and goes with the Block). Stored per person per business in `QuoteUserSettings` (`companyId` + `userId`; list in `swipe.ts`); changes go in the activity log; deleting a business removes them: Nothing, **Delete** (the line goes at once, with an **Undo** bar for 6 seconds), Duplicate (a copy straight under it), Optional extra on/off, Move to section… (the quote's sections, No section, or a new one) and Quantity +1. Out of the box: left Delete, right Duplicate. Everything a swipe does can also be done from the line's sheet (Remove and Duplicate are there too) for keyboards and screen readers.
- **The PDF opens inside Grid (built, Nov 2026):** Preview PDF, a revision's PDF, the signed copy and an uploaded quote's PDF all open on their own page, `/quotes/<id>/pdf` (`/rev/<revision>`, `/signed`), instead of a browser tab or the phone's PDF app (which left the installed app). The server turns the PDF into page pictures (shared `renderPdfPages` in `@grid/db`, at the server's **Quote PDFs** level in Settings › Plans & PDFs: Low 150, Medium 200, High 250 dpi; changing it redraws each quote the next time it's opened, since the level is part of the cache key) shown in the shared `PageViewer` (`@grid/ui`, also used by Documents), with **Download** for the file. Pictures are kept in `<files>/.cache/quotes/pdf/<quoteId>/<fingerprint>`: an unchanged PDF reuses them, a changed draft gets new ones, and only the newest 4 per quote are kept. The draft preview saves what's on screen first. The client's own pages (`/q/<token>`) still open the PDF normally.
- **Text sections from templates:** inclusions, exclusions, assumptions, payment terms, validity period (default 30 days).
- **Terms & conditions files (decided Nov 2026):** a business keeps its T&C as PDFs at **Settings › Terms & conditions** (`/quotes/terms`, `quotes.settings.manage`): name, upload, **Upload a new version** (older versions are kept, so quotes already sent keep the exact file they went with), archive (never deleted while a quote uses it).
  - **Each quote template has a default** T&C file and a default way of sending it (template settings, `termsDocId`, `termsPlacement`), e.g. "Builder T&C" on Builder tender and "Homeowner T&C" on Homeowner quote.
  - **On each quote** the T&C row shows the template's choice and lets you pick another file or None (`Quote.termsChoice` `TEMPLATE | CHOSEN | NONE`, `termsDocId`), and choose how it goes: **On the end of the PDF** or **As a separate file** (`Quote.termsPlacement`; empty = the template's).
  - **On the end:** its pages go after the quote's pages in the sent PDF, so the client's link, the signature and the seal cover them. In a signed copy they sit between the quote and the signing certificate.
  - **Separate:** emailed as a second attachment, and the client's page has **Terms & conditions (PDF)** to open it. They must be able to open it before signing; the consent tick names it ("…including its terms and the Terms & conditions (Homeowner T&C)") and the signing certificate records its name and SHA-256, so the signature is tied to that exact file.
  - The sent revision's snapshot keeps the T&C's name, version, file, SHA-256, page count and placement, so changing the file or the template later never changes a sent quote. The plain-text **Terms** box stays for short terms.
  - **Built (Nov 2026):** `blocks/quotes/terms.ts`, `QuoteTermsDoc` and `QuoteTermsVersion` (PDF files attached to `quotes`, pages counted with pdf-lib), Settings › Terms & conditions with View inside Grid (page pictures in `<files>/.cache/quotes/terms/<version>`), Upload a new version, Rename, Archive and Bring back. The quote type's template settings are `termsDocId` and `termsPlacement`. On the end: the quote and the certificate are drawn without page numbers, joined with the T&C pages by pdf-lib, then "Page x of y" is stamped on the quote's and certificate's pages counting every page (the T&C keep their own footers). Separate: a second email attachment, `GET /api/public/quotes/q/<token>/terms`, links on the client's page and above the consent tick, and `SignInput.attachments` puts "Also agreed to (SHA-256)" on the certificate. A **T&C file note** element (`quotes.termsFile`, shown only when there's a file) is in the starters.
- **Attachments:** photos, plan extracts, data sheets (Documents block).

### 3a. Tax settings (company-configurable)

Owners set their own tax naming and rules in company settings; nothing is hard-coded to GST.

- **Tax name:** e.g. GST, VAT, Sales Tax, HST; shown on quotes, PDFs and totals ("GST (10%)", "VAT (20%)").
- **Tax codes (rates):** one or more, each with a name, rate and short label, e.g.
  - Australia: `GST 10%`, `GST-free 0%`
  - UK: `VAT standard 20%`, `VAT reduced 5%`, `Zero-rated 0%`, `Exempt`
- **Default tax code** for new lines; each **price item, assembly and quote line can carry its own tax code** (e.g. GST-free items).
- **Voiding a quote** (decided and built Dec 2026, like voiding an invoice): an **accepted** quote that's called off (the client pulled out, or it was accepted by mistake) gets **Void** or **Void and redo** on its page (`quotes.send`), with an optional reason. A sent quote is still **Withdrawn** instead. Not while an invoice that isn't voided was made from it. The quote becomes **Voided**: kept as a record, out of totals, earnings, invoices and the handover list; its job stays as it is; the client's link says it's been cancelled since it was accepted. **Void and redo** also makes a new draft copy (same client, address, lines and settings) with the **next quote number**, linked both ways ("Redoing Q-1042" / "Redone as Q-1043"). An uploaded quote has Void only (no lines to redo). `voidQuote()` in `blocks/quotes/service.ts`.
- **Deleting a quote** (decided and built Dec 2026, changed the same month, `docs/recently-deleted.md`): only a quote that's finished with: a **draft**, or a **withdrawn, declined, expired or voided** one. A sent quote is withdrawn first and an accepted one voided first. A never-sent draft can be deleted by whoever writes quotes; the rest by Owners and Admins (`quotes.delete`). Not while an invoice (not deleted or voided) was made from it. It goes to Recently deleted: off every list, its client's `/q/…` link stops working. Its job stays (it holds the photos and notes; since Dec 2026 every quote is on a job). Deleting an empty job takes its draft and voided quotes with it, and putting the job back brings them back (`stage-2-projects.md` "Deleting a job"). Admins put a quote back from Settings › Recently deleted (an old Quoting job that went with it comes back too); removed for good (with its PDFs and signing records) once Recently deleted runs out. Its number is never given out again (`NumberFloor`). `blocks/quotes/deleting.ts`.
- **Deleting a tax rate** (built November 2026): the rate's sheet has **Delete**, which first shows what uses it (price list items, draft quotes, the default). Those move to another rate you pick, or to No tax. The rate is then hidden (`TaxCode.deletedAt`) but kept, so quotes already sent with it still add up; their PDFs never change anyway. "In use" off still just hides a rate from the pickers. Routes: `GET /api/quotes/settings/codes/:id/usage`, `DELETE /api/quotes/settings/codes/:id?moveTo=<rate id>` (left out means No tax).
- **Prices entered as tax-exclusive or tax-inclusive** (company default, overridable per quote, e.g. inclusive for homeowners, exclusive for builders).
- **Business registration label and number** printed on quotes: e.g. "ABN", "VAT No.", "GST No.", "EIN".
- **Currency and number format:** currency code/symbol and locale (e.g. AUD `$1,234.56`, GBP `£1,234.56`, EUR `1.234,56 €`).
- **Rounding:** per line or on the total (company setting).
- **"Tax invoice"/document wording** is configurable for jurisdictions that require specific titles.
- **Defaults from the company's country** at setup (Australia → GST, 10%, ABN, AUD, tax-exclusive for business clients), all editable.
- **Snapshotting:** every sent revision stores the tax name, codes, rates and inclusive/exclusive mode used, so changing settings later never alters a quote already sent or accepted.
- Totals show a **tax breakdown by code** when more than one rate is used.
- The same settings apply to variations and to the accounting export.

### Take-off from plans

- **Planned for phase 4c** (`docs/roadmap.md`, "Phase 4c"): the trade icon library (an accordion per trade, with search), placing icons on plans, counts.
- **The flow:** on the quote, **Take-off** opens the job's plans. Every quote has a job from the start (Dec 2026, `docs/stage-2-projects.md` "Job first, then quote"), so plans can be uploaded before the work is won. (Before that, a quote with no job got a hidden **Quoting job** here.) Upload plans, place icons, then come back to the quote's **Take-off** section and tap **Add to quote**.
- When the job's plans are in the app, **quantities come from markup icons and measurements**: e.g. 42 "Double GPO" icons on Level 2 → 42 × "Double GPO installed"; cable run measurements → metres.
- **Numbered versions, set per job** (`docs/roadmap.md`, "Numbered versions of an icon"): the same icon can be DGPO 1 (standard) and DGPO 2 (expensive) on one job. Each number links to its own price list item (later an assembly) through `JobIconVersion`, and becomes its own quote line. Nothing carries over between jobs. A number with no item yet shows **Pick an item** in the Take-off section.
- Take-off lines remember their source (sheet, revision, icon type, layer).
- **When a plan revision changes the counts**, the quote shows a "Take-off changed" banner with the differences, and you choose to update or keep.
- **Built (phase 4c part 2, Nov 2026):** the Take-off section, Quoting jobs and "Take-off changed"; see "What part 2 built" under Phase 4c in `roadmap.md`. Lengths into metres and per-sheet sources come later.

### Internal vs client view

- **Internal:** cost, margin, labour hours, notes to self.
- **Client view, chosen per quote:** lump sum only, section totals, or fully itemised; show or hide quantities.

## 4. Foreman drafts → review → send

1. **Foreman** creates a quote (usually a quick quote on site), adds photos and notes, and taps **Submit for review**. Status: `SUBMITTED`. Foremen can't send to clients.
2. **Owners/Estimators are notified.** Reviewer opens it, can **edit anything** (prices, items, margin, text), add internal comments, or **return it to the Foreman** with notes (`CHANGES_REQUESTED`).
3. Reviewer **approves and sends** (`SENT`). The Foreman is notified that it went out, and of the outcome later.
4. Every edit by the reviewer is tracked (who changed what), visible internally.

Also available without Foremen: an Estimator draft can require Owner approval before sending (company setting).

## 5. Versions

- Each send creates a **revision** (Rev A, B, C …); earlier revisions are read-only.
- **Compare** any two revisions: added/removed/changed lines and total difference.
- Client sees only the latest sent revision (with history if the company allows).

## 5a. Variations (built Dec 2026)

Decided Nov 2026 (`blocks/quotes-variations-plan.md` in the Grid project) and changed 11 Dec 2026: a Variation can be added once the main quote has **gone to the client or been accepted**, not only once accepted.

- **A job has one main quote and its Variations.** A Variation is a quote of its own (`Quote.variationOfId` → the main quote), so it has everything a quote has: lines, Kits, markups, PDF, sending, signing, Record acceptance, Void and redo.
- **Always the main quote's.** A Variation of a Variation is a Variation of its main quote. **New variation** on a variation's page makes the main quote's next one.
- **Numbered under the main quote**: Q-1040-V1, Q-1040-V2… in the order made (`variationNumber`; the main quote's `lastVariationNumber` makes sure a number is never given out twice, even after a delete). The full number is in `number`, so Jump to search, the Quotes list and PDFs show it as it is. A voided Variation's **Void and redo** makes the main quote's next Variation (V3), not a new main quote.
- **Same job, client, address and template** as the main quote. Title "Variation to <main quote's title>" to start with.
- **Where:** the job's **Quote card** lists Variations under their main quote, and its **+** offers **New variation** once the main quote is sent or accepted (New quote and Attach a quote PDF while there's no live main quote). The main quote's page has a **Variations** card with the list and **New variation**; a Variation's page says "Variation of Q-1040".
- **One main quote still holds:** `assertRoomForMainQuote` and the Quote card only count main quotes, so Variations never block or count as a second main quote.
- **The job's stage** (New → Quoted → Active) follows the main quote: a Variation being sent, declined, withdrawn or voided doesn't move it (`variation: true` on the `quotes.sent` / `declined` / `withdrawn` / `voided` events). An accepted Variation still makes the job Active.
- **Invoices** take accepted Variations like any accepted quote on the job.
- **Deleting:** a main quote can't be deleted while it has Variations (its `inUse` answers for "Quote"). A Variation is deleted like any quote (drafts, withdrawn, declined, expired or voided).
- **From a report** (`docs/reports-block.md` "Quote from a report"): once the main quote is sent or accepted, Make a quote makes a Variation with the report's items as lines.
- **Stored for later:** `Quote.completedAt`, for marking a Variation done on its own (the Earnings widget's week). Withdrawing or declining a main quote that has Variations is allowed; they stay listed under it.

## 5b. Quotes list filters (decided and built 15 Dec 2026)

The Quotes list has the same Filters dialog as the Jobs table and Sites list (`docs/stage-2-projects.md` "The Jobs table"): a filter icon button inline on the right of the search box, chips for what's on, Save as an icon beside the dialog's close button, Saved filters (`SavedFilter.list` "quotes"), filters in the web address and the last ones remembered on the device.

- **Show:** Open (drafts and sent), Drafts, Sent, Won (accepted), Lost (declined, expired, withdrawn or voided; once there is one), All, each with its count.
- **Sent quotes that are:** Not opened yet, Opened (email tracking or the link), Past valid date. Offered on Open, Sent and All while there's a sent quote.
- **Sent:** This week, This month, This financial year, or Custom From and To, by the date it was sent (drafts aren't sent, so they drop out).
- **Client, Suburb, Assigned to, Lead source:** each quote has its job's (every quote is on a job), worked out by Jobs' own `jobFilterGroups()` (exported from `@grid/block-projects`), so they match the Jobs table.
- **Type:** Main quote, Variation, Uploaded PDF. **Value:** Under $1,000, $1,000 to $5,000, $5,000 to $20,000, Over $20,000 (the total incl. tax shown on the list).
- **Sort by:** Recently changed (the default), Biggest, Valid until (soonest), Quote number.
- The heading says how many quotes show and what the sent ones are worth ("$12,400 waiting for an answer").
- `GET /api/quotes/list?q=` returns every quote matching the search (all statuses) with its groups (`blocks/quotes/list-page.ts`); the page opens with them all, so only a search asks the server again.

## 6. Sending and acceptance

- Sent as a **PDF from the company's own template (§6a, Document Templates block)** + a **secure link** (unguessable, expires with the quote) showing the same design online.
- Client can view, **ask a question** (thread back to the company), tick options, and **accept by signing**. Signing is covered in full in §6b.
- Status: `DRAFT → SUBMITTED → CHANGES_REQUESTED → SENT → VIEWED → ACCEPTED | DECLINED | EXPIRED | WITHDRAWN`.
- Reminders: to the company when a quote has been viewed but not answered, and before expiry. Optional follow-up email to the client.
- Sending uses the company's own SMTP where set (stage 6).

### When accepted

- **Client is a company on the app with a project:** you're proposed into their project's contract chain under them, with the agreed scope and value (they confirm, per the stage 2 placement rules).
- **Otherwise:** a new project is created from the quote (client, site address, scope, accepted value).
- The accepted quote becomes the **contract baseline**: variations (stage 8) are priced from the same price list and linked back to it.
- Accepted value and selected options are locked; any later change is a variation.

## 6a. Editable PDF templates

Provided by the **Document Templates block** (`templates-block.md`), which quotes plug into by registering a document type:

- `quotes.quote`: the quote PDF and the client's online quote view.
- **Placeholders registered by quotes:** `{client_name}`, `{client_contact_name}`, `{client_email}`, `{client_phone}`, `{client_address}`, `{client_abn}`, `{quote_number}`, `{quote_revision}`, `{quote_title}`, `{quote_date}`, `{quote_valid_until}`, `{quote_site_address}`, `{quote_subtotal}`, `{quote_discount}`, `{quote_tax_total}`, `{quote_total}`, `{tax_name}`, `{currency}`, `{project_name}`, `{project_address}`, `{builder_name}`, `{prepared_by_name}`, `{prepared_by_phone}`, `{prepared_by_email}`, `{approved_by_name}`. (Company and page placeholders come from the templates block.)
- **Blocks registered by quotes:** line items table (columns, grouping by section, show/hide quantities, item photos; follows the quote's client view), options table, totals with tax breakdown by code, inclusions/exclusions/assumptions/terms, acceptance block (filled when signed online).
- **Starter templates:** "Builder tender" (formal, itemised by level), "Homeowner quote" (friendly, lump sum with photos), "Quick quote".
- **Choosing a template:** default per quote mode; `Client.preferredTemplateId`; changeable before sending.
- **Snapshots:** every sent revision stores `templateVersionId` and the rendered `pdfKey`, so sent and accepted quotes never change.

## 6b. Digital signatures on acceptance

Signing uses the shared **`signatures` core service** (see below), so variations, completion sign-offs and SWMS sign-ons can use the same flow later.

### Signing flow (client, on the secure link)

1. **Review:** the client reads the quote (the exact sent revision) and ticks any options. The total updates live.
2. **Confirm identity:** a 6-digit **one-time code** is sent to the email the quote was sent to, or by SMS if a mobile is on file. The client can't sign until it's entered. This ties the signature to that inbox or phone.
3. **Details:** full name, plus position and company when the client is a business. If a purchase order number is set as required, the client must enter it.
4. **Sign:** the client **draws** a signature (finger, mouse or stylus) or **types** their name, rendered in a signature font. The company chooses which of these are allowed.
5. **Agree:** two required ticks:
   - "I agree to sign electronically";
   - "I accept this quote, including the terms and selected options".

   The terms are shown in full (not just linked) before signing.
6. **Done:** a confirmation screen. Both the client and the company get an email with the **signed PDF** attached.

The client can **decline** instead, with an optional reason. The quote becomes `DECLINED` and the company is notified.

### What gets recorded (tamper-evident)

- **The exact document signed:** a SHA-256 hash of the rendered revision PDF *as shown to the client*, plus the revision ID, the options selected and the final total. The signature is bound to that hash.
- **Signer:** name, position/company, email or phone verified by one-time code, and the signature image (drawn or typed).
- **Audit trail**, with server timestamps for each event:
  - link opened and viewed;
  - code sent and verified;
  - options changed;
  - consent given;
  - signed or declined;
  - signed copy emailed.

  Each event records IP address and device/browser. Stored in `SignatureEvent`, which is append-only and never edited.
- **Signed PDF:**
  - the original quote with the acceptance block filled in (name, signature, date, selected options);
  - an appended **signing certificate page**: signer, verification method, timestamps, IP, document hash and a short verify code;
  - the whole file is then **digitally sealed** (PDF signature, PAdES), so Adobe Reader and similar show "signed and unaltered" and flag any later edit;
  - optionally an RFC 3161 trusted timestamp, if the company configures a timestamp service.
- **Verify page:** the short code on the certificate page (`/verify/XXXX-XXXX`) lets anyone holding the PDF check it matches the stored record. They upload the file, or the page confirms the hash.

### Other ways to accept

- **In person on a tablet:** "Sign on this device" hands the screen to the client in a locked signing view. They can't navigate away; the app returns to the Foreman after signing.
  - The one-time code still goes to the client's phone or email.
  - If they have neither, the Foreman confirms "Client identity sighted". This is recorded as the verification method.
  - Works **offline**: the signature is stored on the device and synced. Its timestamps are marked device time until the sync confirms them.
- **Several signers**, e.g. both homeowners, or a body corporate and a property manager:
  - the quote can need one or all listed signers, in any order or a set order;
  - it becomes `ACCEPTED` when the last required signer signs.
- **Recorded acceptance**, when the client accepted by email, phone or a signed paper copy:
  - an Owner or Estimator can mark the quote accepted and must upload the evidence (email, scan) and note how it was accepted;
  - it's clearly labelled **"Accepted (recorded by staff)"**, not "Signed by client", on the PDF and in reports.

### Rules

- A signature only applies to the **revision that was signed**:
  - a new revision issued afterwards needs a new signature;
  - the signed one stays locked, and later changes are variations.
- The signing link expires with the quote. One-time codes expire after 10 minutes, with limited attempts.
- **Withdrawing** a quote invalidates unsigned links straight away.
- Only Owners/Estimators can withdraw a quote or record acceptance; this permission already exists.
- Signature images and signed PDFs are kept for as long as the company keeps the quote's records. They're never shown publicly; the verify page shows only match / no match and the signing date.

### Legal note

- Electronic signatures with consent and a reliable way to identify the signer are generally recognised in Australia (Electronic Transactions Act 1999 (Cth) and state equivalents) and in many other countries.
- Some documents and states have extra rules. Companies should check their terms with their own adviser.
- The app records what it can to support this. It doesn't give legal advice.

### `signatures` core service (shared)

- Provides the signing view, one-time codes, consent capture, the audit trail, PDF sealing and the verify page.
- Blocks register a **signable document type** in their manifest (`signableTypes`), like document and email types:
  - `quotes.acceptance` now;
  - later `variations.approval`, `projects.completion`, `safety.swms_signon`, `inductions.acknowledgement`.
- **Sealing certificate:**
  - self-hosted servers generate their own on setup (stored with the server's secrets);
  - the hosted site uses one platform certificate;
  - companies can optionally upload their own certificate so the seal shows their company name.

## 7. Reporting (Owners/Estimators)

- Win rate, quoted vs won value, average margin, by client and by quote type.
- Quotes pending, expiring soon, viewed-not-answered.
- Later: quoted vs actual hours once timesheets exist.

## 8. Later

- **Accounting export** (Xero/MYOB): accepted quotes, deposits and progress claims for invoicing, rather than building invoicing in.
- Deposits/progress claim schedules on acceptance.
- Supplier API price feeds (instead of CSV), where suppliers offer them.

## 9. Permissions

- `quotes.view`: view quotes (Owner, Estimator)
- `quotes.create`: create/edit drafts (Owner, Estimator)
- `quotes.draft`: create and submit drafts for review, see own drafts only (**Foreman**)
- `quotes.review`: review, edit, return or approve submitted drafts (Owner, Estimator)
- `quotes.send`: send to clients, withdraw (Owner, Estimator)
- `quotes.costs.view`: see cost and margin (Owner, Estimator; off for Foremen by default)
- `quotes.pricebook.manage`: price list, assemblies, supplier imports, templates (Owner, Estimator)
- Client records: `clients.manage` in the clients Block (Owner; Estimator later)
- `quotes.reports.view`

**Estimator is a built-in role** (decided). When this block is built, add `ESTIMATOR` to the core system roles (`packages/core/src/block.ts` `SYSTEM_ROLES`), give it a display name in the companies block, and let blocks declare `grants.ESTIMATOR`. Default Estimator grants: all `quotes.*` permissions except company-wide settings it doesn't need, plus `companies.members.view`. Companies can still copy it into custom roles.

## 10. Menus

- `sidebar.main`: "Quotes" (shown only with `quotes.view` or `quotes.draft`)
- `header.actions` (phone): "New quick quote" for Foremen
- `home.widgets`: "Quotes to review", "Awaiting client", "Expiring soon"
- `settings.company`: "Price list", "Tax & currency" (branding and templates live in the Document Templates block's settings)
- `project.tabs`: "Quote" on projects created from or linked to a quote (financial permission required)

## 11. Data model sketch

- `Client`: `companyId`, `linkedCompanyId?` (if on the app), `name`, `abn?`, `contacts Json`, `addresses Json`, `defaultTerms`.
- `PriceItem`: `companyId`, `kind` (`LABOUR | MATERIAL`), `name`, `unit`, `cost Decimal`, `sell Decimal?`, `markupPct?`, `supplier?`, `supplierCode?`, `deletedAt`.
- `PriceItemHistory`: `priceItemId`, `cost`, `at`, `source` (`MANUAL | IMPORT`).
- `Assembly`: `companyId`, `name`, `unit`, `sellOverride?`.
- `AssemblyComponent`: `assemblyId`, `priceItemId?`, `childAssemblyId?`, `qty`.
- `JobIconVersion` (was `IconAssemblyLink`; numbered versions are set per job): `companyId`, `projectId`, `iconKey`, `number`, `name?`, `priceItemId?`, `assemblyId?`.
- `Quote`: `companyId`, `clientId`, `number`, `title`, `mode` (`QUICK | ESTIMATE`), `status`, `projectId?`, `siteAddress`, `validUntil`, `clientView` (`LUMP | SECTIONS | ITEMISED`), `createdById`, `reviewerId?`, `currentRevisionId`.
- `QuoteRevision`: `quoteId`, `label`, `sections Json` (snapshot), `totals Json`, `text Json`, `sentAt?`, `sentById?`.
- `QuoteLine`: `revisionId`, `sectionKey`, `kind` (built as `LABOUR | MATERIAL | null`; assemblies later), `source` (`ITEM | ASSEMBLY | ONEOFF`), `refId?`, `description`, `qty Decimal`, `unit`, `cost Decimal`, `sell Decimal`, `taxCodeId`, `labourHours Decimal`, `optional Boolean`, `takeoffSource Json?`.
- `TaxSettings` (1:1 with company): `taxName`, `pricesIncludeTax Boolean`, `registrationLabel`, `registrationNumber`, `currency`, `locale`, `rounding` (`LINE | TOTAL`), `documentTitle`, `defaultTaxCodeId`.
- `TaxCode`: `companyId`, `name`, `label`, `rate Decimal(6,4)`, `exempt Boolean`, `active Boolean`.
- `PriceItem` and `Assembly` gain `taxCodeId?` (falls back to the company default).
- `QuoteRevision.taxSnapshot Json`: tax name, codes, rates, inclusive mode and currency at the time of sending.
- `QuoteEvent`: `quoteId`, `type` (`SUBMITTED | RETURNED | APPROVED | SENT | VIEWED | QUESTION | ACCEPTED | DECLINED | EXPIRED | WITHDRAWN`), `byUserId?`, `note`, `at`.
- `QuoteAcceptance`: `revisionId`, `method` (`SIGNED_ONLINE | SIGNED_IN_PERSON | RECORDED_BY_STAFF`), `signatureRequestId?`, `evidenceKey?`, `recordedById?`, `selectedOptions Json`, `total Decimal`, `at`.
- (`signatures` service) `SignatureRequest`: `companyId`, `type` (signable type key), `targetId`, `documentHash`, `documentKey`, `signerRule` (`ANY | ALL | ORDERED`), `status` (`PENDING | COMPLETED | DECLINED | EXPIRED | VOID`), `sealedPdfKey?`, `verifyCode`, `expiresAt`.
- `SignatureSigner`: `requestId`, `order`, `name`, `email?`, `phone?`, `position?`, `verifiedBy` (`EMAIL_CODE | SMS_CODE | ID_SIGHTED`), `signatureKind` (`DRAWN | TYPED`), `signatureKey?`, `consentAt?`, `signedAt?`, `declinedAt?`, `declineReason?`.
- `SignatureEvent` (append-only): `requestId`, `signerId?`, `type` (`OPENED | CODE_SENT | CODE_VERIFIED | OPTIONS_CHANGED | CONSENTED | SIGNED | DECLINED | SEALED | EMAILED | VERIFIED_LOOKUP`), `ip`, `userAgent`, `deviceTime?`, `at`.
- `QuoteLink`: `quoteId`, `token` (unguessable), `expiresAt`.

Money as `Decimal(12,2)`; all tables UUID + `updatedAt` + soft delete per sync conventions. Quick quotes can be drafted offline and submitted when back online.

## 12. Build order

1. Tax & currency settings; clients, price list (labour, materials), quick quotes, PDF.
2. Foreman draft → review → send workflow.
3. Assemblies and supplier CSV import.
4. Sections, options, revisions and compare; secure link; signed acceptance through the `signatures` service (one-time code, drawn or typed signature, audit trail, sealed PDF with certificate page, verify page). Later in this step: in-person signing, multiple signers, recorded acceptance.
5. Acceptance → project creation / chain placement; baseline for variations.
6. Take-offs from markups and measurements, revision change detection (phase 4c: trade icons, Quoting jobs).
7. Reporting; accounting export.
