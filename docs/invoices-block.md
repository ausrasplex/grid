# Invoices and Xero

Two Blocks, decided Nov 2026:

- **`invoices`**: Grid's own tax invoices. Always the master record: Grid makes every invoice, whoever ends up numbering, sending or tracking it.
- **`xero`**: an optional connection to the business's Xero. When it's on and connected, Settings › Invoicing can hand invoices to Xero. When it's off, or never set up, Grid does all the work and nothing changes.

Invoices depends on Quotes (tax settings, tax codes and the money maths live there). Xero depends on Invoices and talks to it only through Invoices' `index.ts` and its events.


> **Materials on invoices (Dec 2026, Materials part 5 step 3):** a draft's **Lines › Materials** adds materials priced from their cost and the job's, client's, category or business markup, kept on the line with where it came from. See `materials-block.md` §8 "What step 3 built".

## 1. Where an invoice comes from

- **A job marked Completed** (`projects.completed`): when *Settings › Invoicing › Make a draft when a job is finished* is on (the default), Grid makes a **draft** for that job, unless it already has an invoice that isn't voided.
  - The lines are the job's **accepted quotes**: each accepted quote's sent revision, its lines plus the optional extras the client chose. A quote made outside Grid (an uploaded PDF) becomes one line for its total.
  - No accepted quote: the draft has no lines, titled with the job's name, so it's still on the list as something to do.
- **New invoice** on the job page (the **+** on the Invoices card at the top of the job), for a deposit or a job invoiced in parts too.
- **Lines from the price list (Dec 2026):** a draft's Lines card has **Price list** beside Add line, the same picker as quotes (search, Labour / Materials, Favourites on top), so materials and labour go on at their sell price (with tax added when the invoice's prices include it). "What's it for?" is kept in title case like quote titles.
- The Owner reviews every draft. Nothing is sent without someone pressing **Approve**.

Reopening a job leaves its invoices alone.

## 2. Send with

One setting, *Settings › Invoicing › Send with*. The Xero choices only show while the Xero Block is on.

| | **Grid** (default) | **Xero** | **Grid, with a copy in Xero** |
|---|---|---|---|
| Who numbers it | Grid (prefix + next number) | Xero | Grid |
| Who emails it | Grid, PDF attached | Xero, from Xero | Grid, PDF attached, with Xero's **Pay now** link when Xero has one |
| Who tracks payment | Grid: payments added by hand | Xero, read back into Grid | Xero, read back into Grid |
| Send again, by hand (§3c) | Grid | Xero | Grid |
| Automatic overdue reminders | (later) Grid | Xero | Xero (Grid doesn't send its own) |

Rules that keep it from getting messy:

- **Only one side numbers invoices.** In *Grid, with a copy in Xero* the Xero copy uses Grid's number, so the client's payment reference matches what's in Xero. Use a prefix of your own (Settings › Invoicing warns when the prefix is Xero's default `INV-`).
- **No silent fallback.** If Xero can't be reached (not connected, the connection expired, Xero is down), an invoice set to *Xero* waits as **Waiting for Xero** with the reason, and the Owner is told to reconnect. Grid never emails it itself instead. In the copy mode Grid has already sent it; only the copy waits (**Copy waiting**), and is tried again.
- **Each invoice keeps the Send with it was approved with** (`Invoice.sendWith`). Changing the setting only affects invoices approved after.
- **Xero's copy is approved** (`AUTHORISED`), never a draft, because Xero won't record payments against drafts, and it's **marked as sent** so Xero doesn't show it as unsent.
- **Payments in the Xero modes come from Xero only.** Grid's Add payment is for Send with Grid. The Xero copy's payments (and part payments) show on the invoice and the job.

## 3. An invoice's life

`DRAFT` → Approve → (`WAITING`, Xero only) → `SENT` → `PART_PAID` → `PAID`. `VOID` from any sent state with no payments.

- **Draft**: lines, title, due date, notes on the PDF and internal notes can all change. Delete sends it to Recently deleted.
- **Deleting an invoice** (decided and built Dec 2026, `docs/recently-deleted.md`): approved invoices are tax records (kept 5 years, numbered in order), so only a **draft** (`invoices.create`) or a **voided** invoice (`invoices.delete`, Owners only) can be deleted; anything approved is Voided first. It goes to Recently deleted, hidden from every list; an Owner puts it back from Settings › Recently deleted while its job, client and quotes are there. Removed for good, with its PDF, once Recently deleted runs out; its number is never used again (the counter only goes up) and a copy in Xero isn't touched. `blocks/invoices/deleting.ts`.
- **Approve**: freezes it (a snapshot like a quote's revision: client, business, lines, totals, tax), gives it its number (Grid numbering), makes and keeps its PDF, then sends it (email, or "I'll send it myself").
- **Sent invoices don't change.** To fix one: **Void and redo** voids it (and its Xero copy) and opens a new draft with the same lines. An invoice with payments can't be voided, in Grid or Xero: it's locked.
- **Due date**: issue date + *Settings › Invoicing › Days to pay* (14), changeable per invoice. Overdue shows on the list.

### 3a. Receipts (decided and built Dec 2026)

When an invoice is **paid in full**, the client is emailed a receipt with its PDF attached, by itself.

- **Whatever made it paid**: the last payment added by hand (Send with Grid) or Xero telling Grid it's paid (webhook or the 30-minute check). Both emit `invoices.paid`; the Block's own listener queues `invoices.receipt` (background, so adding a payment doesn't wait on Chromium and the email).
- **Once per invoice, automatically.** `Invoice.receiptSentAt` is claimed before sending, so Xero's webhook and its check arriving together never send two. Paid, a payment taken off, then paid again doesn't send a second. A failed send clears the claim, says why in History and the job tries again (2 more tries).
- **Who to**: where the invoice was emailed (`sentTo`), else the client's email. None, or email not set up: nothing is sent and History says why.
- **Grid sends it in every Send with mode**, from the business's email (Settings › Business email), with email tracking like the invoice: it shows on the invoice's Emails card. Xero doesn't send receipts by itself, so there's no doubling up.
- **Part payments get no receipt** (later, if wanted).
- **The PDF**: titled *Receipt* (changeable), stamped PAID, drawn with the business's default **Receipt** template (§3b): by default who paid, the job, each payment (date, how, reference, amount), the invoice's total and the GST it included, Paid and *Still owing $0.00*. Not kept as a file: drawn from the frozen snapshot and the payments when it's sent or downloaded.
- **The email**: "Receipt for INV-0007: <job>", a thank-you (or the business's own message), the amount paid incl. GST and the day.
- **On the invoice** (paid only): a Receipt card with where and when it was emailed, **Send receipt…** / **Send again…** (`invoices.send`, any address) and Download.
- **History** has a line for every receipt sent (automatic, or by hand with who pressed it) and every one that couldn't go, with why. A send by hand that fails also says so on screen.
- **Settings › Invoicing › Receipts**: *Email a receipt when it's paid* (on by default), the title, and an optional message.

The PDF is titled *Tax invoice* (changeable), with the business's name, ABN and logo, the client (and their ABN when known), the issue and due dates, each line with its tax label, the tax total, and *How to pay* (the business's own bank details, written in Settings › Invoicing). It's drawn with the business's default **Invoice** template (§3b).

### 3b. Invoice and Receipt templates (decided and built Dec 2026)

Invoices and receipts are designed in **Settings › Document templates** like quotes, with the same editor, elements and placeholders (`docs/templates-block.md`). The Invoices Block registers two document types: **Invoice** (`invoices.invoice`) and **Receipt** (`invoices.receipt`), both needing `invoices.view` to preview with a real invoice.

- **One default per business** (decided Dec 2026). No picking a template per invoice or per client yet (later, if wanted).
- **The invoice's template is frozen at Approve**: the default Invoice template's current version goes in the snapshot (`templateVersionId`), so an approved invoice always looks the same, even after the template changes. A draft's preview uses the default as it is now. Invoices approved before templates have no version and keep the built-in layout (`document.tsx`), which looks the same as the Standard starter.
- **The receipt uses the default Receipt template as it is when it's sent or downloaded** (receipts aren't kept). Each emailed one notes the version in `RenderedDocument`, as approved invoices do.
- **Starters**: Invoice: **Standard invoice** (the layout invoices always had, the default) and **Simple invoice** (friendly, amounts only, one big total). Receipt: **Standard receipt** (the default) and **Short receipt** (a thank-you and the amount paid).
- **Invoice elements**: Bill to, Job, Line items (columns, group by section, table look), Totals (subtotal, tax lines, highlight, width), Notes, How to pay (the bank details from Settings › Invoicing, the reference and due lines; one per template). **Receipt elements**: Bill to and Job (Received from on the starter), Payments (how and reference columns), Paid totals (invoice total, tax included, paid, and Still owing or Paid as the last line). The receipt is always stamped PAID.
- **Placeholders**: `{invoice_number}` (Draft on a draft), `{invoice_title}`, `{invoice_date}`, `{invoice_due_date}`, `{invoice_job_number}`, `{invoice_quote_numbers}`, `{invoice_site_address}`, `{invoice_notes}`, `{invoice_payment_details}`, `{invoice_footer_note}`, `{invoice_subtotal}`, `{invoice_tax_total}`, `{invoice_total}`, the client, job and prepared-by ones, and on receipts `{receipt_paid_date}`, `{receipt_paid_total}`, `{receipt_owing}`, `{receipt_payment_count}` and `{invoice_document_title}`. `{document_title}` is the invoice's or receipt's title from Settings › Invoicing.
- Code: `blocks/invoices/doc/` (values, elements, starters, the two document types).


## 3c. Send again (built Dec 2026)

For an overdue invoice, or a client who asks for it again.

- **Send again…** on any approved invoice that's Sent, Part paid or Paid (`invoices.send`). On an **overdue** one that still has money owing, the page shows an **Overdue** box (due date, what's still to pay, when it was last emailed) with **Send reminder…** instead.
- **Send with Grid** and **Grid, with a copy in Xero**: Grid emails the kept PDF (as approved, never changed) to the address it went to first, or another. The message is filled in and can be changed: a reminder says when it was due and that it hasn't been paid in full ("If you've already paid, thank you…"); otherwise "Here's invoice … again", or "a copy… paid in full" for a paid one. Under it: the total, paid so far and still to pay (part paid), the due date marked overdue, Xero's pay link (copy mode) and how to pay. A reminder's subject is "Reminder: Tax invoice INV-0007 is overdue". Tracked like the first email (Opened, clicks) on the Emails card.
- **Send with Xero**: Xero emails it again to the contact's email in Xero, with its own PDF and message (`invoices.sendAgain` → the xero Block, `POST /Invoices/{id}/Email`), as it did first. Xero's daily email limit applies; a failure says why.
- History gets a line for each one ("Reminder emailed to …", "Copy emailed to …", or why it couldn't go), Totals shows **Emailed again** (how many times, the last day), and Activity says "Sent a reminder for an invoice" or "Emailed a copy of an invoice". `Invoice.resentCount` and `lastResentAt` count them.
- Not sent again: drafts, voided invoices, and ones still on their way to Xero.

## 3d. Attachments and the files link (decided Dec 2026)

Anything on the job can go with an invoice: before/after photos, a job document, the signed quote. The invoice PDF is still what's attached to the email; everything else sits behind one private link in it, opened with a code emailed to the client.

### Picking what goes (drafts only)

- A draft has an **Attachments** card with **Attach…**. It opens a sheet of everything the job has, grouped by where it comes from, with thumbnails, ticks and a search box. Ticked things are listed on the card in order; the arrows change it, ✕ takes one off.
- What's offered comes from each Block through the core **`jobAttachables`** hook (`list` what the job has, `file` the one to send). Invoices never imports those Blocks, so a new Block offers its own by adding the hook. Part 1: **Photos** (photos), **Job documents** (documents: job documents and ones pinned to the job, the current version), **Quotes** (quotes: each sent quote's signed copy, else the PDF that was sent, or an uploaded quote's PDF; variations too). Later: plan sheets with markups, the handover schedule, the photo report.
- Only what the person can see is offered (each Block checks its own view permission). Changing attachments needs `invoices.create`, like the rest of the draft.
- **Void and redo** brings the attachments across to the new draft (as they are on the job now).

### Approve

- Each attachment is **copied** as Grid keeps it (the invoice's own file, `blockId: "invoices"`). Changing or deleting the photo later never changes what the client gets, the same as prices locking on the day you quote. Something deleted from the job since it was ticked is left off and History says so.
- **Remove location from photos** (Settings › Invoicing, **off** by default): when on, the GPS position is taken out of each photo's copy as it's made (the picture itself isn't touched). Photos taken with Grid's camera are already shrunk on the phone with no location in them; this is for photos and documents uploaded as files.
- The email says what's there and gives the link:
  *Photos and files for this job (6): <link>. You'll be asked for a code, which we'll email to this address.*
- **Send with Xero**: Xero's own email can't carry the link, so Grid emails the link separately, from the business ("Photos and files for INV-0007"), to the same address. Tracked like every client email.
- **I'll send it myself**: the link is on the invoice to copy; codes go to the client's email.
- No attachments: no link, and the email reads as it always has.

### The link: `/i/<token>`

1. Opening it shows the business's name and logo, the invoice number and **Send me a code**. Nothing about the job shows before the code.
2. The code only goes to an address this invoice was emailed to (the first email and any Send again), shown partly hidden: `j•••@hammondbuilders.com.au`. With more than one, they pick which. There's no box to type an address, so a forwarded link can't get a code sent somewhere else.
3. **Code rules**: 6 digits, works for 10 minutes and only once, 5 wrong tries and they need a new code, at most 5 codes an hour.
4. The right code shows the page on that phone or computer for **30 days** (a cookie), never past the link's end. Ticking off "Remember this device" makes it this visit only (12 hours).
5. The page: the invoice (number, total, due, what's owing, **Download invoice PDF**), the photos in a grid that opens full size, other files with their size, a download for each original, and **Download all** (a .zip).

### When the link stops

- **90 days after it's paid in full** (Settings › Invoicing › *Keep the files link working*: 30, 90, 365 days after paid, or always). Unpaid invoices' links keep working.
- **Voided**: straight away.
- **Turn off link** on the invoice (`invoices.send`), and **New link** (the old one stops; use Send again to email it).
- **Send again** (§3c) puts the link in the email too while it works, and adds that address to the ones that can get a code. (Send with Xero: Xero emails it again without the link; copy the link from the invoice.)

### What's recorded

- History on the invoice, and Settings › Activity with the client's email as who: code sent (to which address), a wrong code, opened, each file downloaded, Download all. Each with the date, time, IP address and device.
- The invoice's **Attachments** card shows the link, when it was last opened and how many times, Copy link, Turn off and New link.

### Code

`blocks/invoices/attachments.ts` (picking, copying at Approve, location removal in `photo-location.ts`), `files-link.ts` (the link, codes, the cookie), `public.ts` (`/api/public/invoices/i/…`), `ui/InvoiceAttachments.tsx`, `ui/FilesLink.tsx` (the public page). Tables `InvoiceAttachment`, `InvoiceFilesLink`, `InvoiceFilesLinkEvent`.

## 4. Xero: connecting

Settings › Xero (Owner, `xero.manage`):

1. Make a **Web app** at developer.xero.com (My Apps › New app). Its redirect URI is shown on the page: `<Grid's address>/api/xero/callback`.
2. Paste its **client id** and **client secret** (kept encrypted, `encryptSecret()`), Save.
3. **Connect to Xero**: Xero's sign-in, pick the organisation. Grid keeps the organisation, and the tokens encrypted.

These are business settings in the app, not environment variables: nothing new in the Unraid template.

- Scopes (Xero's granular scopes, required for apps made since 2 March 2026): `openid profile email offline_access accounting.invoices accounting.contacts accounting.settings.read`.
- Xero's free Starter tier (5 connections) is plenty for one business on a self-hosted Grid.
- Tokens refresh by themselves (Xero's refresh tokens change on every use, so the new one is saved every time). A refresh that fails marks the connection **Needs reconnecting** and every Xero invoice waits.
- **Disconnect** removes Grid from the organisation at Xero and forgets the tokens. Invoices already in Xero keep their link.

### Matching, set once

- **Tax codes**: each of Grid's tax codes to a Xero tax rate. Defaults: a code with a rate → `OUTPUT` (GST on Income), 0% → `EXEMPTOUTPUT` (GST Free Income). The page lists Xero's own rates to pick from.
- **Income account**: the account code invoice lines go to (default `200`, Sales). Picked from Xero's revenue accounts.
- **Clients ↔ contacts**: the first time a client is invoiced, Grid looks for a Xero contact with exactly the same name, else makes one (name, email, phone, ABN). The match is remembered (`XeroContactLink`). With Send with *Xero* and Email, the contact's email is set to the address the invoice is going to, because Xero emails the contact.

## 5. Xero: what happens when

- **Approve** (`invoices.approved`): Xero pushes the invoice straight away (`POST /Invoices`, with an `Idempotency-Key` of the invoice's id so a retry never makes two). Then:
  - *Xero*: Xero's number comes back onto the invoice. Email asks Xero to email it (`POST /Invoices/{id}/Email`); Xero has its own daily limit on these, and hitting it leaves the invoice waiting to try again. "I'll send it myself" just marks it sent in Xero.
  - *Copy*: marked as sent in Xero, and its **Pay now** link (`/OnlineInvoice`) saved for Grid's email.
  - Failing: the reason goes on the invoice, and `xero.push` tries again in the background (5 tries).
- **Void** (`invoices.voided`): the Xero copy is voided too.
- **Payments come back** two ways:
  - **Webhooks** (instant, when Grid's address is reachable from the internet): set up in the Xero app with `<Grid's address>/api/public/xero/webhook` and paste its **webhook key**. Grid checks Xero's signature on every call (HMAC-SHA256 of the exact body) and answers Xero's "intent to receive" check.
  - **A check every 30 minutes** (`xero.sync`, always on): asks Xero about every Xero invoice not yet paid or voided, 50 at a time, and tries waiting ones again.
  - Either way Grid reads the invoice's status, amount paid and payments, and updates the invoice (Part paid, Paid). Voided in Xero → voided in Grid. A paid invoice is locked.
- Xero allows 60 calls a minute and 1,000 a day on Starter. A 429 waits and tries again.

## 6. Permissions

- `invoices.view`: see invoices (Owner; Foreman by default).
- `invoices.create`: make and change drafts (Owner, Foreman).
- `invoices.send`: approve, send, add payments, send receipts, void (Owner).
- `invoices.settings`: Settings › Invoicing (Owner).
- `xero.manage`: Settings › Xero (Owner).

## 7. What part 1 built

- `invoices` Block: drafts from completed jobs and accepted quotes, New invoice, the draft editor, Approve with email or "I'll send it myself", Grid numbering, the PDF (kept as a file, shown inside Grid), Add payment, Void, Void and redo, Delete draft, the Invoices list (Drafts, Waiting, Unpaid, Overdue, Paid, All), the Invoice card on job pages, Settings › Invoicing.
- `xero` Block: Settings › Xero (app details, Connect, Disconnect, tax and account matching), contacts matched or made, push on Approve for both Xero modes, email through Xero, void, webhooks with signature checks, the 30-minute check, retries.
- Core: public routes can read a request header and the exact bytes sent (`PublicRequest.header`, `PublicRequest.raw`), for webhook signatures.

## 8. Later

- A receipt for each part payment (only paid in full gets one now).
- Automatic overdue reminder emails for Send with Grid (Send again by hand is built, §3c; `resentCount` and `lastResentAt` are kept for this).
- Paying from the `/i/<token>` page (it shows the invoice and its files since §3d).
- Picking an invoice or receipt template per invoice or per client (one default per business for now).
- Progress claims and deposits (docs/quotations-block.md §8), variations onto invoices.
- Credit notes. MYOB as a second connection, the same way as Xero.

## This week's earnings on Home (Dec 2026)

The Invoices Block offers the **This week's earnings** Home widget (`invoices.earnings`, permission **See earnings**, Owners and Admins): every **payment** that came in this week, part payments included, split into ex tax and tax like its invoice as approved, with last week and the Owner's weekly goal from Settings › Widgets. Payments on voided or deleted invoices don't count. Details in `docs/home-widgets.md`, "This week's earnings".

