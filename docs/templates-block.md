# Document & Email Templates block: agreed design

Status: **basics built** (phase 3a): `DocTheme` (logo, accent colour, business details, licence, footer) under Settings › Branding with a sample PDF; `DocShell` document frame; `renderPdf` (puppeteer-core + Chromium in the image, JavaScript off, no network, only `data:` URLs). **Template editor built** (Nov 2026) for quotes: see "What the editor build made" below. **Email templates built** (Dec 2026) for the emails clients get, in the same editor, plus **Full screen** for both editors: see "What the email build made" below.

> **Words:** in this doc a **Block** (capital B) is a Grid feature package (Quotes, Photos…). The drag-and-drop pieces a template is built from are **elements** (heading, rich text, photo grid…), so the two never get mixed up. Block id `templates`, depends on `companies`. **Required (core) block**: always on, because any block that produces a PDF or branded document relies on it.
Build it just before the first block that needs it (Quotes, phase 3); it can ship earlier with the theme only.

## Why its own block

The template designer has its own settings pages, tables, permissions and a background render job. Quotes, variations, progress claims, reports, SWMS, inspection forms, asset tag sheets and future invoices all need branded documents. One block means **one theme, one editor and one renderer** for the whole company, and a new block gets branded PDFs by registering a document type instead of building its own.

## Extension point: document types

Blocks contribute **document types** through their manifest, the same way they contribute menus and permissions. Core gains a new manifest field:

```ts
// blocks/quotes/block.ts
documentTypes: [
  {
    id: "quotes.quote",                 // "<block>.<name>"
    name: "Quote",
    placeholders: () => import("./doc/placeholders"),   // groups + descriptions + sample values
    elements: () => import("./doc/elements"),           // elements only this Block understands, e.g. line items table
    data: () => import("./doc/data"),                   // loads real data for a record id, permission-checked
    starters: () => import("./doc/starters"),           // starter templates to copy from
    permission: "quotes.view",                          // needed to render a real record
  },
],
```

- **Placeholders**: name, group, description, sample value, type (text, date, money, image). Shared groups (`company`, `page`, `today`) come from the templates block itself; blocks add their own (`quote`, `client`, `variation`, `asset` …).
- **Elements**: generic elements come from the templates block; other Blocks add data elements only they understand (quote line items, variation cost breakdown, inspection checklist results, asset QR sheet).
- **Data loader**: given a record id and the request context, returns the placeholder values and element data. Enforces the block's own permissions, so templates never become a way to read data you can't otherwise see.
- **Starter templates**: shipped with the block so companies don't start from a blank page.
- The registry validates document types like other contributions (ids prefixed with the block id, no duplicates). If a block is switched off for a company, its document types disappear from the editor, but saved templates are kept.

## Report templates (photos, and later site diaries and inspections)

Reports are document types too, so a company can design its own instead of the built-in photo report. The photos Block registers:

- **Document type `photos.report`.** Placeholders: `job`, `site`, `client`, plus `report_title`, `report_date`, `prepared_by` and `photo_count`.
- **Photo grid element**, the heart of it. Options:
  - **Which photos:** all, Before only, After only, or Before and After.
  - **Filters:** an area (building / level), a date range, or photos ticked by hand when the report is made.
  - **Layout:** photos per row (1–4), size, landscape or square crop.
  - **Grouping:** by area, by tag (Before, then After), by day, or Before/After pairs side by side.
  - **Under each photo:** caption, area, date and time, who took it (each can be turned off).
- **Notes element:** the job's notes for the same filter, as a list.
- **Starter templates:** "Photo report" (today's built-in layout), "Customer handover" (cover page, Before/After pairs, sign-off), "CES evidence" (job and address details, test-result photos in a grid) and "Defect report" (one photo per row with a large caption).

Making a report: on a job, **Report** → pick a template (the company default is preselected) → adjust the filters → preview → **Save PDF** or **Email to customer**. A sent report is a snapshot (see Versions and snapshots), so it never changes afterwards, even if photos are later edited.

Until the templates Block exists, the photos Block keeps today's fixed report page; that becomes the "Photo report" starter.

## What the block provides

### Company theme (one per company)

- Logos (light/dark), primary and accent colours, fonts (curated list, embedded), page size (A4 default; Letter), margins, orientation.
- Default header and footer (logo, company details, `{page} of {pages}`, registration number using the company's label, e.g. ABN / VAT No.).
- Every document type inherits the theme; templates can override parts of it.

### Template editor

- Drag-and-drop elements with **live preview** using sample data or a real record (desktop/tablet; read-only preview on phones).
- **Generic elements:** heading/cover, company details, rich text, image, divider, spacer, page break, two-column container, signature/acceptance, appendix PDF.
- **Elements from Blocks:** whatever the document type registers (e.g. line items table, totals with tax breakdown).
- Simple style controls per element (theme colours, alignment, spacing, borders, font size).
- Element visibility rule: "Show only when {placeholder} is not empty".

### Element options

Drag-and-drop only: owners never write code. Colours default to the company theme, with a custom picker; every option stays within limits that keep output readable and working in every email client.

**Common options (every element):**

| Group | Options |
|---|---|
| Colours | Text colour, background colour (theme swatches or custom hex), **contrast warning** below 4.5:1 |
| Spacing | Padding (all sides linked, or top/right/bottom/left), space above/below |
| Border | Width, style (solid/dashed/dotted), colour, sides, **corner radius** |
| Size | Width (full or % of row), max width, min height |
| Alignment | Left/centre/right; vertical alignment inside columns |
| Visibility | Show only when a placeholder has a value; mobile/desktop/both (emails); PDF only / online view only (documents) |
| Shadow | None / subtle / medium (presets only) |

**Text options** (text, heading, details, footer elements): font (from theme fonts), size (preset scale), weight, italic, underline, line height, letter spacing, text transform, link colour/underline; inline bold/colour, lists, quotes.

**Element-specific options:**

| Element | Extra options |
|---|---|
| Heading | Level H1–H3, optional accent line |
| Image / logo | Image or logo slot, size, crop shape (square/rounded/circle), alt text (required), link |
| Button | Label, link (record link or URL), filled/outline, size, full width on mobile |
| Table (line items, details) | Columns, column widths, header style, striped rows, row/cell borders, number alignment, repeat header on new PDF pages |
| Totals | Lines shown, total highlight style, tax breakdown on/off |
| Columns | 2 or 3, ratio (50/50, 33/67, …), gap, **stack on mobile** |
| Divider | Thickness, style, colour, width |
| Spacer | Height |
| Signature | Lines (name/signature/date), labels |
| Background section | Full-width coloured band behind grouped elements; image background (PDF only) |

Elements registered by a Block declare which common options they support plus their own.

**Template-wide:** page background, content width, page margins (PDF), default font and colours, inherited from the theme and overridable per template.

**Email limits (editor shows a "limited in some email apps" note on these):**
- Corner radius renders square in Outlook desktop; design still works.
- Background images: PDF only.
- Custom fonts fall back to a safe font where unsupported.
- Shadows: PDF and online view only.

**Storage:** options are saved as structured values from fixed lists and ranges (validated server-side), never as raw CSS, consistent with the Safety rules.

**Editor libraries:** dnd-kit (element drag-and-drop), TipTap (rich text with placeholder chips, `{` to insert), MJML (email output), Puppeteer (PDF output).

### Placeholders

- Owner-friendly `{company_name}` syntax plus a **placeholder picker** (search + insert, with descriptions and sample values).
- Unknown placeholders highlighted and listed as warnings before saving.
- Fallbacks: `{client_contact_name|Sir/Madam}`.
- Formatting filters: `{quote_date|date:"d MMM yyyy"}`, `{quote_total|currency}`, `{client_name|upper}`.
- Shared placeholders from this block: `{company_name}`, `{company_abn}`, `{company_registration_label}`, `{company_address}`, `{company_phone}`, `{company_email}`, `{company_website}`, `{company_logo}`, `{page}`, `{pages}`, `{today}`, `{generated_by_name}`.

### Multiple templates and defaults

- Several templates per document type (e.g. "Builder tender", "Homeowner quote").
- Default per document type; blocks can let a record or client choose its own (e.g. `Client.preferredTemplateId`).

### Versions and snapshots

- Templates are versioned; editing creates a new version.
- **Rendering for something that's sent or signed stores the template version and the output PDF**, so it never changes afterwards. Blocks call `render(..., { snapshot: true })` and keep the returned file key.

### Rendering service

- Templates are JSON (theme + elements). The worker renders **JSON → HTML → PDF with Puppeteer**, fonts embedded, as a pg-boss job.
- The same HTML powers **online views** (e.g. the client's quote link), so web and PDF match.
- API for blocks: `render({ docType, recordId, templateId?, format: "pdf" | "html", snapshot? })`.
- The same theme and placeholders drive **email templates** (see Email templates below).

### Safety

- No raw HTML, CSS or scripts from users: elements and style options only; rich text sanitised to an allow-list.
- Placeholder values escaped on insert.
- Images uploaded through storage (type/size checked), never external URLs.
- Puppeteer runs in the worker with network access disabled during rendering.
- Data loaders enforce permissions, so a template preview can't expose records the user can't see.

## Email templates

> **Built Dec 2026**, simpler than designed here: see "What the email build made" above for what's real. The design below stays as the plan for what's not built yet (layouts, sender details, per-type on/off, the email log).

Emails are a second **kind** of template in this block, sharing the company theme, placeholders, editor and permissions with documents. Emails have different rules (email clients are fussy, subjects matter, a plain-text version is needed), so they get their own element set and renderer.

### Extension point: email types

Blocks register **email types** alongside document types:

```ts
// blocks/quotes/block.ts
emailTypes: [
  {
    id: "quotes.sent",                       // "<block>.<name>"
    name: "Quote sent to client",
    audience: "external",                    // "internal" (staff) | "external" (clients, other companies)
    placeholders: () => import("./email/placeholders"),
    data: () => import("./email/data"),      // values for a specific event, permission-checked
    defaults: () => import("./email/defaults"), // default subject + elements
    attachments: ["quotes.quote"],           // document types that can be attached (PDF rendered via templates)
  },
],
```

Examples of email types blocks will register:

| Block | Email types |
|---|---|
| companies | member invited, invite accepted, removed |
| projects | company invited to project, access request (QR) to approve, placement to confirm |
| quotes | quote sent, reminder before expiry, quote viewed (internal), accepted/declined (internal), draft submitted for review (internal) |
| variations | variation submitted, approved, rejected |
| rfis | RFI raised, answered, closed |
| assets | fault reported, inspection due/overdue, asset found (lost-and-found) |
| inductions | induction expiring, credential request to approve, compliance item expiring |
| notifications | daily digest |

### What an owner can edit

- **Subject line** with placeholders, e.g. `Quote {quote_number} from {company_name}: {quote_title}`.
- **Preview text** (the grey line shown after the subject in most inboxes).
- **Body elements** (email-safe set): header with logo, heading, rich text with placeholders, **button** (link to the record, e.g. "View quote"), summary card (key facts from the record), details table, image, divider, footer.
- **Sender details per email type:** From name (e.g. `{company_name}` or `{prepared_by_name} at {company_name}`), **Reply-To** (e.g. the estimator who prepared the quote), optional **CC/BCC** (e.g. BCC the office on every quote sent).
- **Attachments:** automatically attach the record's PDF (e.g. the quote PDF from its document template), on or off per email type.
- **On/off per email type** for company-sent emails (e.g. turn off "quote reminder" emails).

### What owners can't edit

- **System emails** (sign-in links, password reset, email verification, security alerts, "your email address was changed") use **platform-controlled templates**. Companies can't edit them, which stops phishing-style changes and keeps sign-in emails trustworthy. On the hosted site, the platform admin brands them; on a self-hosted server, the Super Admin does.
- **Required content** is always added: the company's name and contact details in the footer, and for staff emails a link to **notification preferences**. Users' own notification preferences (stage 6) always decide whether a notification email is sent to them; a company template can't override them.

### Email layouts (shared header and footer)

**One place edits every email.** A company's emails are built from a **layout** (header + footer + outer styling) wrapped around each email type's body.

- **Layout = header elements + footer elements + frame** (background colour, content width, padding, fonts from the theme).
- Default layout is created from the company theme: logo header; footer with company name, address, phone, website, registration number, and social links if set.
- **Every email template uses a layout**; editing the layout updates **all** emails that use it immediately (new sends only; already-sent emails stay as they were).
- **Multiple layouts** allowed, e.g. **"Standard"** (full branding, for clients and other companies) and **"Internal"** (slim header, for staff notifications). Each email type picks one; block defaults suggest Standard for external and Internal for staff emails.
- Email templates only edit the **body** between header and footer; the editor shows the layout around it, greyed out, with "Edit layout" to jump there.
- **Required content** (company name and contact details; for staff emails, the notification-preferences link) lives in the layout and **must be present and visible before the layout can be saved** (see Required content check below).
- Layouts use the same placeholders (company group, plus `{recipient_name}`, `{today}`).
- Versioned like templates; each sent email logs the layout version as well as the template version.
- **Documents work the same way:** the document theme's header and footer act as the shared layout for every PDF; a document template can opt out on specific pages (e.g. a full-bleed cover page).

#### Required content check

Required items are **locked elements**: they can be moved anywhere in the header or footer, restyled, placed in columns, and surrounded by the company's own text, but **not deleted**. The layout **can't be saved unless every required item is present and visible**.

**Required items:**

| Item | Applies to | Satisfied by |
|---|---|---|
| Company name | all company emails | locked element, or `{company_name}` in text |
| Company contact (phone or email) | all company emails | locked element, or `{company_phone}` / `{company_email}` in text |
| Company address | external emails | locked element, or `{company_address}` in text |
| Notification-preferences link | internal (staff) emails | locked link element only (must link to the preferences page) |

The platform can add required items later (e.g. for a new jurisdiction) without code changes in blocks.

**Editor:**
- Locked elements show a lock icon; drag, restyle and edit surrounding text freely, but the delete action is disabled.
- A **"Required content" checklist** beside the editor ticks off live as each item is satisfied.

**Save validation (server-side, can't be bypassed by the client):**
The layout is test-rendered with the company's real data, for both an internal and an external sample email, and each required item must:
1. **Appear in the rendered output**: the actual value (e.g. the phone number) is found, not just a placeholder name.
2. **Not be hidden**: not inside a "show only when…" condition that could evaluate empty; not zero-size, transparent, `display:none`, or clipped.
3. **Be readable**: at least 11px text and a contrast ratio of at least 4.5:1 against its background (catches white-on-white and tiny text).
4. **Work as a link** where required: the preferences link resolves to the app's preferences URL.

Failures block saving with a specific message, e.g. "Company phone number is missing from the footer" or "Preferences link text is too light to read (contrast 1.8:1, needs 4.5:1)".

**Send-time safety net:**
- Every email is re-checked just before sending. If a required item is missing (e.g. the company later cleared its phone number in settings), a plain fallback line with the missing details is appended to that email, the email still sends, and the owner gets a notification to fix the layout or settings.
- Same rule for document templates where a document type declares required items (e.g. registration number and tax label on quotes, where jurisdictions require them).

Data model additions: `EmailLayout` (`companyId`, `name`, `isDefault`, `currentVersionId`), `EmailLayoutVersion` (`layoutId`, `header Json`, `footer Json`, `frame Json`, `createdById`, `createdAt`); `EmailTemplate` gains `layoutId`; `EmailLog` gains `layoutVersionId`.

### Rendering

- Email JSON → **MJML** → email-safe HTML (works across Outlook, Gmail, Apple Mail; inline styles, table layout, dark-mode friendly).
- A **plain-text version** is generated automatically from the same elements.
- Logo/images: served from the app's public asset URL (or embedded as inline attachments on servers that aren't publicly reachable).
- **No open-tracking pixels** (decided). Pixel tracking is unreliable (Apple Mail preloads images → false opens; Outlook/corporate filters block images → missed opens), costs recipients' privacy, and can hurt deliverability.
- **Link-open tracking instead:** the email's main button links to the record through the app; opening it is recorded against the record (e.g. quote **Viewed**, invite **Opened**) and shown in the email log as "Link opened" with a time. Accurate because it's real activity.
- Possible later: pixel tracking as an **off-by-default** company setting, labelled "approximate".
- Sending goes through the stage 6 email pipeline: company SMTP or system fallback, rate limits, retries, bounce handling.

### Editor

- Same drag-and-drop editor as documents, with an email element set and a **mobile/desktop preview toggle**, plus a **dark-mode preview**.
- **Send a test email to myself** using sample or real data.
- Placeholder picker, unknown-placeholder warnings, fallbacks and formatting filters work exactly as for documents.
- **Reset to default** per email type.
- If a company template fails to render (e.g. after a block update removes a placeholder), the email falls back to the block's default template and the owner is notified.

### Versions

- Email templates are versioned like documents. Each sent email records the template version used, plus subject, recipients and time (in the email log), for audit and "what did we send them?" questions. The email body itself isn't stored long-term unless it's a client-facing record email (e.g. quote sent), which keeps a copy alongside the quote revision.

### Compliance

- Everything sent is **transactional** (about a record or action the recipient is involved in). Marketing emails aren't part of this design; if ever added, they'd need consent and an unsubscribe link (Australian Spam Act).

### Permissions

- `templates.emails.manage`: edit company email templates and sender settings (Owner; Estimator for quote emails)
- `platform.emails.manage`: system email templates (Super Admin)

### Data model additions

- `EmailTemplate`: `companyId` (null = platform/system), `emailType`, `name`, `enabled`, `currentVersionId`.
- `EmailTemplateVersion`: `templateId`, `subject`, `preheader`, `elements Json`, `sender Json` (fromName, replyTo, cc, bcc), `attachDocTypes String[]`, `createdById`, `createdAt`.
- `EmailLog`: `companyId?`, `emailType`, `templateVersionId`, `layoutVersionId`, `to`, `cc`, `subject`, `recordType?`, `recordId?`, `status` (`QUEUED | SENT | BOUNCED | FAILED`), `sentAt`, `linkOpenedAt?`, `error?`.

### Core change needed

Add `emailTypes?: EmailTypeDef[]` to `BlockDefinition` alongside `documentTypes`; the registry validates and exposes `emailTypes()` filtered by enabled blocks.

### Build order

E1. Platform system emails (sign-in, verification) with built-in templates; email pipeline from stage 6.
E2. Email type registration; block defaults for the first notifications.
E3. Email layouts (shared header/footer) + company email editor: subject, preheader, body elements, sender settings, test send, previews.
E4. Attachments from document templates; email log; per-type on/off.

## Permissions

- `templates.theme.manage`: company theme (Owner)
- `templates.manage`: create/edit templates for any document type the user can access (Owner; Estimator for quote types)
- `templates.view`: see templates and preview with sample data
- Rendering a real record also needs the document type's own `permission`.

## Menus

- `settings.company`: "Branding" (theme), "Document templates" and "Email templates" (each grouped by type, from every enabled block). Email templates built Dec 2026 (`templates.emails`, `/templates/emails`). Since 12 Dec 2026 Email templates and **Signatures** sit under **Settings › Emails** with Email tracking.
- `settings.user`: "My signature" (`/templates/my-signature`).

## Data model

- `DocTheme`: `companyId` (1:1), `logoKey`, `logoDarkKey?`, `colors Json`, `fonts Json`, `pageSize`, `margins Json`, `header Json`, `footer Json`.
- `DocTemplate`: `companyId`, `docType` (e.g. `quotes.quote`), `name`, `isDefault`, `currentVersionId`, `deletedAt`.
- `DocTemplateVersion`: `templateId`, `elements Json`, `themeOverrides Json?`, `createdById`, `createdAt`.
- `RenderedDocument`: `companyId`, `docType`, `recordId`, `templateVersionId`, `fileKey`, `format`, `renderedAt`, `renderedById` (written for snapshots).

## Core change needed

`packages/core/src/block.ts`: add `documentTypes?: DocumentTypeDef[]` to `BlockDefinition`; the registry validates ids and exposes `documentTypes()` (filtered by enabled blocks), like `menusFor`.

## Template editor: build plan (decided Nov 2026)

The owner chose the **full editor** as designed above (not a cut-down first version), starting with quotes. Built in three parts:

**Part 1: templates behind the quote PDF**
- Core: `documentTypes` on `BlockDefinition` (`{ id, name, permission, load }`; `load()` returns the placeholders, elements, starters, data loader and template settings). The registry checks ids start with the Block id and aren't repeated, and `documentTypesFor(enabledBlocks)` lists them.
- `DocTemplate` and `DocTemplateVersion` (with `number`, `content Json`, `settings Json`), `RenderedDocument` for snapshots. Unsaved changes live in `DocTemplate.draftContent`/`draftSettings`; **Save** makes the next version. Restoring an old version saves it as a new one.
- **Content** is JSON: page (A4 or Letter, upright or on its side, margins Narrow/Normal/Wide, background), defaults (font, size, text and accent colour, from the theme unless changed), the page footer (text with placeholders, page numbers on or off) and the body: a list of elements, each `{ id, type, options, style, showWhen, showIn, children }`. Options and style are only values from fixed lists and ranges; the server checks every one against the element's declared fields and drops anything else. Never HTML or CSS.
- **Rich text** is stored as TipTap's JSON and turned into HTML by Grid itself (only paragraphs, headings, bold, italic, underline, colour, links, lists, quotes, line breaks and placeholder chips), so nothing typed is ever HTML.
- **Placeholders**: `{name}`, a fallback `{client_contact_name|Sir/Madam}`, filters `date:"d MMM yyyy"`, `currency`, `upper`, `lower`, `title`. Unknown names are listed as warnings. Values are escaped.
- **Generic elements**: document header (logo, business details, title and number), heading, rich text, image (an uploaded picture or the logo), company details, divider, spacer, page break, columns (2 or 3), background section, signature lines, button (online view only). **Quote elements** (registered by Quotes): prepared-for box, job box, introduction, line items (follows the quote's client view), optional extras, totals, terms text, how to accept / acceptance (filled when signed).
- **Fonts** are the ones in the Docker image (Sans (Liberation Sans), Serif (Liberation Serif), Noto Sans, Noto Serif, DejaVu Sans, Mono), plus, since Dec 2026, fonts in the fonts folder and Google Fonts: see "Fonts" below. PDFs still never fetch anything.
- **Starters**, copied into a business the first time templates are listed or a quote is made: **Quick quote** (today's layout, the default), **Homeowner quote** (friendly, big total, scope list) and **Builder tender** (formal, itemised by section, signature lines).
- **Quotes** pick a template (`Quote.templateId`; empty means the client's `Client.preferredTemplateId`, then the business's default). Sending stores `templateVersionId` in the snapshot, so a sent or signed quote is always drawn with the version it was sent with. Quotes sent before templates have none and use Quick quote's built-in layout, which looks the same as before.
- The client's online page (`/q/<token>`) keeps its own phone layout for now; it gets **View as document** (the template's HTML) in part 2.

**Part 2: the editor screen** at Settings › Document templates (`/templates/documents`, `/templates/documents/<id>`)
- Templates grouped by document type: New (from a starter or blank), Duplicate, Rename, Set as default, Delete (not the last one or the default).
- Editor on tablet and computer: elements list on the left (drag in with dnd-kit, drag to reorder, into columns and sections), the page preview in the middle, the chosen element's options on the right (Colours, Spacing, Border, Size, Alignment, Visibility, Shadow, Text, then its own). Phones get the preview and the list read-only, with "Edit on a tablet or computer".
- **Live preview** is the real HTML from the server in a sandboxed frame, with sample data or a real quote you pick; **PDF preview** shows the actual PDF in `PageViewer`.
- Placeholder picker (search, descriptions, sample values; `{` in rich text), unknown-placeholder warnings, contrast warning below 4.5:1, Undo/Redo, Save, Discard changes, History (preview and restore versions).
- Template settings from the document type (for quotes: the T&C file, part 3).

**Part 3: T&C files** (see `quotations-block.md` "Terms & conditions files").

**Later:** email templates (E1–E4 below), photo reports as `photos.report`, and other document types. (Invoices and receipts were added Dec 2026: `invoices.invoice` and `invoices.receipt`, one default per business; see `docs/invoices-block.md` §3b.)

### What the editor build made (and decided)

- **Code:** `types.ts` (fields, elements, content, document type parts), `content.ts` (the shared style fields, checking content and rich text, colours and contrast; pure and tested), `placeholders.ts` (tested), `renderer.tsx` (content → HTML), `elements/generic.tsx`, `documents.ts` (starters, choosing a template, drawing, the editor's service), `ui/` (TemplatesList, TemplateEditor, Outline, fields, RichTextField, tree).
- **Permissions:** `templates.view` (see templates and preview them; Foreman gets it) and `templates.manage` (change them; Owner). Rendering a real record also needs the document type's permission (`quotes.view`).
- **API** at `/api/templates/documents`: list, kit (elements and placeholders without the drawing code), create, get, rename/default, delete, `PUT …/draft` (unsaved changes, kept as you work), `POST …/save` (next version), `GET …/versions/<id>`, `POST …/restore/<id>`, `POST …/preview` (HTML) and `…/preview/pages` (PDF as page pictures in `<files>/.cache/templates/preview/<business>`, newest 6 kept).
- **Element fields** are declared once per element (select, multi, toggle, number, text, richtext, colour, picture) with `showIf`; the same list draws the editor's controls and checks what's saved. Colours are `theme:accent`, `theme:text`, `theme:muted`, `theme:light`, `theme:white` or `#rrggbb`.
- **The preview** is the server's HTML in a sandboxed frame (`allow-same-origin` only, no scripts in the page), drawn at the page's real width (A4 794 px, Letter 816 px, wider on its side) and scaled to fit, so it lays out like the PDF. The page footer only shows on the PDF.
- **Editing:** tap an element in the preview or the outline to pick it. Add elements by tapping (goes under the picked one) or dragging into the outline; drag rows to reorder or into columns and sections (the innermost place under the pointer wins). Columns going from 3 to 2 move the last column's elements into the one before. Undo/Redo (Ctrl/Cmd+Z, Shift+Z or Y), 100 steps.
- **Images** in templates are uploaded through `/api/files` and attached to `templates` on save; anyone in the business can see them (`fileAccess`). PNG and WebP are drawn from the original (see-through backgrounds), photos from the display copy.
- **Placeholders added:** `{company_registration}` ("ABN 12 345 678 901", empty without a number); quotes add `{document_name}` (Quote, never "· Accepted"), `{quote_reference}`, `{quote_options_total}`, `{quote_lines_heading}`, `{quote_accept_instructions}`, `{client_first_name}`, `{client_role}`, `{client_business_name}`, `{signed_by_name}`, `{signed_date}`, `{quote_terms_file_name}`, `{quote_terms_file_where}`.
- **Document header lines:** a "Label: value" line whose value is empty is left out, including one whose placeholder is the last thing on the line ("Quote: {invoice_quote_numbers}" with no quotes); fixed Dec 2026.
- **Not yet:** item photos in the line items table (the snapshot has no photos yet), `Client.preferredTemplateId` on the client's own page (it's set from a quote), a quote's online page fully drawn by its template (it keeps its own phone layout and gets **View as document**).
- **Full screen** (Dec 2026, both editors): the button beside Save hides Grid's menus and fills the screen with the editor (elements, preview and options get all the room), and asks the browser for its own full screen too where it's allowed (not on iPhones). Leave it with the same button or Esc. Sheets (History, PDF preview) still open over it.

### Fonts (built Dec 2026)

The owner asked for Google Fonts in quotes, invoices and every other PDF from a template, downloaded to the server when picked, and fonts of their own from a folder; then for emails too.

- **One font picker, three groups** (the Font field on Page & settings, and each element's Font under its text style, which can also be "Template's font"):
  - **Default:** Grid's own fonts, plus every font file in the **fonts folder**: `FONTS_ROOT`, `/config/fonts` in the image, so **appdata/grid/fonts** on Unraid (made at start-up; no new template field, it's inside Appdata). .ttf, .otf, .woff and .woff2, up to three folders deep. Grid reads each file's real family name, weight and italic (`fontkit`), not the file name, so a family's four files show as one font. Read again at most every 30 seconds: drop a font in and it's there, no restart.
  - **Downloaded:** Google Fonts already on the server.
  - **Google Fonts:** the rest of Google's list (about 1,900 open-licence families), filtered by kind (Sans Serif, Serif, Display, Handwriting, Monospace) and search, 60 at a time with Show more. Picking one downloads it and chooses it.
- **Shared by the whole server** (decided): downloaded fonts aren't a business's own; one copy for every business on the server (`DownloadedFont`, no `companyId`; `downloadedForCompanyId` only says whose Activity the download shows in).
- **Who:** anyone who can change templates (`templates.manage`) can download and remove fonts; anyone who can see templates can pick downloaded and Default ones (decided).
- **What's downloaded:** only the styles text can ask for: regular, bold (only if it's 600 or heavier), italic and bold italic, each the closest Google has (`pickFaces()`). Google sends plain .ttf files (no browser details are sent), checked as fonts before they're kept, from `fonts.gstatic.com` only. Kept in the **files folder** at `fonts/google/<family>/<weight>[i].ttf`, so Grid's backups cover them; the stray-file sweep knows them.
- **Google's list** comes from `fonts.google.com/metadata/fonts` (no API key), kept in the cache for a week. Without internet the last list is used; with none, the Google group says Grid can't reach it, and Default and Downloaded fonts keep working.
- **Removing** (decided): a downloaded font can be removed (the bin beside it, with its size) only when no template in any business on the server uses it, in its saved version or unsaved changes; otherwise it says which of yours use it and how many in other businesses. Its files go too. Older versions and documents already sent aren't checked: their PDFs are already made, and an old version brought back falls back to a built-in font of the same kind.
- **Drawing:** a template keeps the font as `"google:Roboto"` or `"folder:Trebuchet MS"` (`fonts-rules.ts`; names only letters, numbers, spaces and `- _ . &`). For PDFs the files go inside the HTML as `data:` addresses, so Chromium still fetches nothing. The editor's preview loads them from Grid instead (`/api/templates/fonts/preview`), because folder fonts can be megabytes. Every custom font falls back to a built-in font of its kind (serif for Serif…) if its file has gone.
- **Emails** (decided: allowed): the same picker, with a note. A sent email carries no font files: Google Fonts go as a link to Google's style sheet (Apple Mail and iPhones show them), folder fonts by name only (they show if the reader has the font, which is why web-safe fonts in the folder work well), and Gmail and Outlook use the fallback. The email's CSS turns font names' double quotes into single ones before inlining (`singleQuotesInStyles()`: juice throws on `&quot;`).
- **API:** `GET /api/templates/fonts` (Default and Downloaded), `GET …/fonts/google`, `POST …/fonts/google { family }`, `DELETE …/fonts/<id>`, `GET …/fonts/preview?font=<value>[&weight=&italic=]`. Downloads and removals write the audit log (`DownloadedFont`).
- **Not yet:** uploading a font from the editor (the folder is the way for now), choosing a font's other weights (light, black) for an element, the stray-file sweep for unused folder fonts (they're yours to manage).

### What the email build made (and decided, Dec 2026)

The owner asked for emails to be customisable like Invoices and Quotes: move details around and add branding with the same drag-and-drop editor.

- **Emails are a kind of document type**, not a second registry: `DocumentTypeDef.kind: "email"` (core), ids ending in `Email` (`quotes.sentEmail`). So templates, versions, unsaved changes, starters, defaults, Duplicate and History all work the same, in the same tables (`DocTemplate`, `DocTemplateVersion`). This replaces the separate `emailTypes` / `EmailTemplate` design above.
- **Settings › Email templates** at `/templates/emails` (and `/templates/emails/<id>` for the editor): the list grouped by email, like Document templates. Same permissions (`templates.view`, `templates.manage`); no separate `templates.emails.manage` yet.
- **Which emails:** every business email to a client.
  - Quotes: **Quote sent** (`quotes.sentEmail`), **Signed copy** (`quotes.signedEmail`), **Code to sign a quote** (`quotes.codeEmail`, sent by Signatures as `<block>.codeEmail`, so any Block that uses signing can add its own).
  - Invoices: **Invoice sent**, **Invoice sent again** (a copy), **Overdue reminder**, **Receipt**, **Photos and files link (with Xero)**, **Code to open photos and files**.
  - Handover: **Handover link**.
  - Team alerts (asset faults, Not seen…) and Grid's own emails (sign-in, Wallet reminders) stay plain words. Grid's own emails never use a business's template.
- **How a Block sends one:** it keeps writing its subject and plain words as before, and adds `template: { type, values }` to the mail (`EmailTemplateUse` in `@grid/core`). The app's mail pipeline (`apps/web/src/lib/mail.ts`) draws the business's default template for that email with those values (`composeEmail()` in `emails.tsx`). If there's no template for it, or it can't be drawn, the Block's own words go instead and the error is logged: **the email always goes**.
- **Registering one:** `emailTypeParts({ subject, placeholders, starters })` from `@grid/block-templates/email-types`; starters are built with `emailStarter` (`header()`, `text()`, `message()`, `details()`, `button()`, `code()`, `divider()`, `footer()`, `note()`). Data is the placeholder values themselves; sample values come from each placeholder's sample.
- **Placeholders:** the business's (`{company_name}`…) plus the email's own. Most client emails have `{client_name}`, `{client_first_name}`, `{message}` (what was typed in the Message box when sending, else Grid's usual words, so it's never empty), `{sender_name}`, `{sender_email}`. Links are placeholders too (`{view_link}`, `{pay_link}`, `{files_link}`, `{handover_link}`), empty when there isn't one.
- **Subject and preview line** are the template's settings (placeholders work, unknown ones warned about like the body's). A blank subject after filling falls back to the Block's.
- **Email elements** (`elements/email.tsx`), drawn with tables and inline styles only (no flex, no CSS variables, no shadows, px sizes): Email header (logo and name, left/centred/right), Heading, Text (rich text), **Message** (keeps line breaks), **Details box** ("Label: value" lines, empty ones left out, the first line standing out), Button (a coloured table cell, so it's a button in Outlook too; left out when its link is empty), **Code** (big letters), Picture, Divider, Space, Columns (stacked on phones), Background section, **Business details**. Style groups: colours, spacing, border, alignment and text (no size in mm, no shadow).
- **The email** (`email-renderer.tsx`): a 600 px white card on a background colour (light grey by default, the template's Email › Background), the preview line hidden at the top. Before sending, `juice` turns the CSS into inline styles (phones' media queries are kept), pictures (the logo, uploads) go as attachments shown inside the email (`cid:`), not `data:` addresses that Gmail and Outlook won't show, and the plain-text version is made from the same HTML (`html-to-text`: links written after their words, "Label: value" in the details box).
- **Required content** (simplified from the layouts design above): every client email must show the business's name, a phone or email, and the address, each only when Branding has them. The editor lists them with a tick or a cross; at send time, an email missing any gets a plain line with the business's details added at the bottom. The **Business details** element covers all three and is in every starter.
- **Email tracking** still works: an email drawn from a template brings its own HTML, so its links (`href`s) go through Grid and the picture goes before `</body>` (`trackHtml()` in `blocks/sending/tracking-rules.ts`, tested). Grid's plain-text-to-HTML is only used for emails without a template.
- **The editor for emails:** the preview is the email under an inbox line (From, Subject, preview line), on a **Computer** (680 px) or **Phone** (390 px; phones start on it). **Send test** emails it to you with sample details ("Test: " in the subject). There's no PDF, and the page, margins and page footer options are replaced by the email's background. Visibility keeps "Only when {placeholder} has a value" (Where is for documents only).
- **Code:** `email-types.ts` (registering, starters), `email-rules.ts` (plain text, required details, cleaning values, pictures as attachments; pure and tested), `email-renderer.tsx`, `elements/email.tsx`, `emails.tsx` (`composeEmail`, `previewEmail`, `sendTestEmail`; server only). API: `GET /api/templates/documents?kind=email`, `POST /api/templates/documents/<id>/test`; the preview takes the settings so the subject shows.
- **Not yet:** shared email layouts (one header and footer for every email), Reply-To/CC/BCC per email, attachments on/off per email, turning an email off, the sent email's template version in the email log, dark-mode preview, previewing with a real record.

### Signatures (built Dec 2026)

The owner asked for a `{signature}` shortcode for emails, reports, invoices and other documents: each person's signature goes where it's used, nothing when it isn't. Plan: `blocks/email-signatures-plan.md` in the Grid project.

**Decided**
- **The business sets the signatures**, not each person, but people have different roles (and, later, departments), so a business has **several signature designs** and chooses who uses each.
- **Full drag-and-drop**: a design is a template of the document type **`templates.signature`** (`kind: "signature"`, registered by this Block itself), made in the email editor with the email elements (not Message, Code or Email header) plus **Drawn signature**. Versions, History, Duplicate, Full screen, Send test all work. **Person placeholders** fill in for whoever it's from, so one design does the whole team: `{person_name}`, `{person_first_name}`, `{person_job_title}`, `{person_role}`, `{person_department}` (empty until Departments), `{person_mobile}`, `{person_email}`. Lines whose value is empty drop out (Details box).
- **`{signature}` works everywhere**: every document and email template (the `signature` placeholder is in every kind but signatures themselves), the **Signature** element (Text group; "When there's no signature, show" defaults to `{sender_name}`), and **the message typed when sending** (`{signature}` and `{signature|Jamie}` in a value are swapped too).
- **Where it's set up: Settings › Emails › Signatures** (`/templates/signatures`, `templates.view` to see, `templates.manage` to change): Designs (New from a starter, a copy or blank; Open; Who uses it; Duplicate; Delete), **Team details** (each member's job title and mobile; an empty mobile uses their Profile phone), and **Members can change their own job title and mobile** (off by default).
- **Who uses it** (`SignatureAssignment`): a design is given to **Everyone**, a **role**, a **department** (stored, hidden until Departments arrive) or a **member**, as **Default** or **Allowed**. One Default per target: making a design someone's Default moves the old one to Allowed. When several Defaults fit, the most specific wins: member › department › role › everyone; between two departments, `SignatureSettings.departmentOrder` (for the drag-and-drop order list when Departments come), else the first joined. Everyone's Default can't be deleted; deleting another design sends its people back to their Default.
- **Starters:** **Standard** (drawn signature, name, job title, mobile, email, logo; everyone's Default the first time) and **Short** (name · business, mobile). The first time a business opens Signatures (or sends anything), they're copied and Standard is given to Everyone as Default.
- **Choosing:** **Profile › My signature** (`/templates/my-signature`, Settings › You) lists the designs you're allowed, each drawn with your details; picking one makes it yours (`SignaturePerson.chosenTemplateId`, cleared back to the Default if it's taken away). On **Send** screens (quote, invoice approve and Send again, report Send and Email again, handover link) the **Signature** picker (`@grid/block-templates/signature-picker`) shows when you have more than one design and the email's template or your message uses `{signature}`, for just this email (`signatureDesignId` on the Send body). It warns when both use it ("already in this email").
- **The drawn signature belongs to the person** (`DrawnSignature`, keyed by user, no business), like the Wallet: drawn with a finger or stylus in Profile › My signature, cropped to what's drawn, kept as a clear-background PNG (checked as a real PNG on the server). Only they can draw, redraw or remove it (audit `DrawnSignature`: drawn, redrawn, removed). It stays when they leave a business. An Owner previewing someone else's signature sees where it goes, never the signature itself. It isn't an e-signature (the quote-signing `signatures` Block is separate; this one's code is in `templates`).

**Whose signature**
| Where | Whose |
|---|---|
| An email sent by tapping Send | The sender, with the design they picked (`signature: { userId, designId }` on the mail) |
| Report PDF | The report's creator (`preparedById`) |
| Quote PDF | The sender, kept on the revision's snapshot; drafts: the preparer |
| Invoice PDF and its receipt | The approver, kept on the invoice's snapshot at Approve |
| Receipts sent by themselves | Whoever sent the invoice (or the person who tapped Send receipt) |
| Emails with nobody behind them (signing codes, files link codes) | The business's Default for Everyone, with the person's details left out |

**How it's drawn** (`signature-rules.ts`, pure and tested; `signatures.tsx`)
- `freezeSignature(companyId, { userId, designId })` picks the design (`designToUse`: picked if allowed › chosen › Default), fills it with the person's values and drawn signature and returns a **`FrozenSignature`** `{ html, text, versionId, userId }`: tables and inline styles in a `.grid-signature` box whose own CSS shields it from a PDF's table borders, pictures as `data:` addresses (emails turn them into `cid:` attachments as usual).
- Documents and emails are drawn with a stand-in (`SIGNATURE_TOKEN`) where the signature goes; afterwards `insertSignature()` swaps it for the HTML, splitting a paragraph around it (tables can't go inside a `<p>`). Plain emails get its text (`insertSignatureText`).
- `renderDocument({ …, signature })` takes a kept `FrozenSignature`, `{ userId, designId }` to draw now, `null` for none, or nothing (the business's own). **Kept as sent:** quotes keep it on `QuoteSnapshot.signature`, invoices on `InvoiceSnapshot.signature`; reports and invoices keep their PDFs anyway. Snapshots now also keep `preparedBy.id`.
- **Emails** (`apps/web/src/lib/mail.ts`): the signature is drawn at most once per email and only when the template (its content has a Signature element or `{signature}`) or the words ask for it. `OutgoingMail.signature` (`MailSignature` in `@grid/core`); never on Grid's own `"server"` emails.
- The editors' previews show the signature of whoever is looking; a design's preview has **Preview as** (sample person or a member).
- **Starters** of client emails end with the Signature element in place of `{sender_name}` (new businesses; templates already copied aren't touched).

**Data:** `SignatureAssignment`, `SignaturePerson` (`companyId`+`userId`: job title, mobile, chosen design), `SignatureSettings` (members edit details, department order), `DrawnSignature` (migration `20261212000000_signatures`). Deleting a business removes its assignments, details and settings; drawn signatures stay with their people.

**API** (`/api/templates/signatures…`): `GET /` (the Signatures page), `PUT /designs/:id/assignments`, `PUT /settings`, `PUT /people/:userId` (Owner, or yourself when allowed), `POST /test`, `GET`/`PUT /mine` (`?emailType=`, `?previews=1`), `GET`/`PUT`/`DELETE /drawn` (no business needed). Designs themselves use the `/documents` routes.

**Not yet:** Departments (assignments and the order list are ready), a dark-mode or real-email preview of signatures, choosing a design per client, signatures in SMS and on team alerts (they stay plain).

## Build order

1. Theme + render service (Puppeteer job) + generic elements + shared placeholders.
2. Document-type registration in core; first consumer: quotes.
3. Template editor with live preview, placeholder picker, warnings.
4. Multiple templates, defaults, versioning and snapshots.
5. Further consumers: photo reports (`photos.report`), variations, SWMS, asset tag sheets; email templates.
