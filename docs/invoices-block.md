# Invoices and Xero

Two Blocks, decided Nov 2026:

- **`invoices`**: Grid's own tax invoices. Always the master record: Grid makes every invoice, whoever ends up numbering, sending or tracking it.
- **`xero`**: an optional connection to the business's Xero. When it's on and connected, Settings › Invoicing can hand invoices to Xero. When it's off, or never set up, Grid does all the work and nothing changes.

Invoices depends on Quotes (tax settings, tax codes and the money maths live there). Xero depends on Invoices and talks to it only through Invoices' `index.ts` and its events.

## 1. Where an invoice comes from

- **A job marked Completed** (`projects.completed`): when *Settings › Invoicing › Make a draft when a job is finished* is on (the default), Grid makes a **draft** for that job, unless it already has an invoice that isn't voided.
  - The lines are the job's **accepted quotes**: each accepted quote's sent revision, its lines plus the optional extras the client chose. A quote made outside Grid (an uploaded PDF) becomes one line for its total.
  - No accepted quote: the draft has no lines, titled with the job's name, so it's still on the list as something to do.
- **New invoice** on the job page (the Invoices card at the top of the job), for a deposit or a job invoiced in parts too.
- The Owner reviews every draft. Nothing is sent without someone pressing **Approve**.

Reopening a job leaves its invoices alone.

## 2. Send with

One setting, *Settings › Invoicing › Send with*. The Xero choices only show while the Xero Block is on.

| | **Grid** (default) | **Xero** | **Grid, with a copy in Xero** |
|---|---|---|---|
| Who numbers it | Grid (prefix + next number) | Xero | Grid |
| Who emails it | Grid, PDF attached | Xero, from Xero | Grid, PDF attached, with Xero's **Pay now** link when Xero has one |
| Who tracks payment | Grid: payments added by hand | Xero, read back into Grid | Xero, read back into Grid |
| Overdue reminders | (later) Grid | Xero | Xero (Grid doesn't send its own) |

Rules that keep it from getting messy:

- **Only one side numbers invoices.** In *Grid, with a copy in Xero* the Xero copy uses Grid's number, so the client's payment reference matches what's in Xero. Use a prefix of your own (Settings › Invoicing warns when the prefix is Xero's default `INV-`).
- **No silent fallback.** If Xero can't be reached (not connected, the connection expired, Xero is down), an invoice set to *Xero* waits as **Waiting for Xero** with the reason, and the Owner is told to reconnect. Grid never emails it itself instead. In the copy mode Grid has already sent it; only the copy waits (**Copy waiting**), and is tried again.
- **Each invoice keeps the Send with it was approved with** (`Invoice.sendWith`). Changing the setting only affects invoices approved after.
- **Xero's copy is approved** (`AUTHORISED`), never a draft, because Xero won't record payments against drafts, and it's **marked as sent** so Xero doesn't show it as unsent.
- **Payments in the Xero modes come from Xero only.** Grid's Add payment is for Send with Grid. The Xero copy's payments (and part payments) show on the invoice and the job.

## 3. An invoice's life

`DRAFT` → Approve → (`WAITING`, Xero only) → `SENT` → `PART_PAID` → `PAID`. `VOID` from any sent state with no payments.

- **Draft**: lines, title, due date, notes on the PDF and internal notes can all change. Delete removes it.
- **Approve**: freezes it (a snapshot like a quote's revision: client, business, lines, totals, tax), gives it its number (Grid numbering), makes and keeps its PDF, then sends it (email, or "I'll send it myself").
- **Sent invoices don't change.** To fix one: **Void and redo** voids it (and its Xero copy) and opens a new draft with the same lines. An invoice with payments can't be voided, in Grid or Xero: it's locked.
- **Due date**: issue date + *Settings › Invoicing › Days to pay* (14), changeable per invoice. Overdue shows on the list.

The PDF is titled *Tax invoice* (changeable), with the business's name, ABN and logo, the client (and their ABN when known), the issue and due dates, each line with its tax label, the tax total, and *How to pay* (the business's own bank details, written in Settings › Invoicing). It's drawn with a template from Settings › Document templates (see §7a); invoices approved before templates keep the built-in layout.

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
- `invoices.send`: approve, send, add payments, void (Owner).
- `invoices.settings`: Settings › Invoicing (Owner).
- `xero.manage`: Settings › Xero (Owner).

## 7. What part 1 built

- `invoices` Block: drafts from completed jobs and accepted quotes, New invoice, the draft editor, Approve with email or "I'll send it myself", Grid numbering, the PDF (kept as a file, shown inside Grid), Add payment, Void, Void and redo, Delete draft, the Invoices list (Drafts, Waiting, Unpaid, Overdue, Paid, All), the Invoice card on job pages, Settings › Invoicing.
- `xero` Block: Settings › Xero (app details, Connect, Disconnect, tax and account matching), contacts matched or made, push on Approve for both Xero modes, email through Xero, void, webhooks with signature checks, the 30-minute check, retries.
- Core: public routes can read a request header and the exact bytes sent (`PublicRequest.header`, `PublicRequest.raw`), for webhook signatures.

## 7a. Invoice templates (part 2)

- Document type **`invoices.invoice`** (`blocks/invoices/doc/`), so Settings › Document templates has **Invoice** next to Quote, with the same editor, live preview, PDF preview, versions and page art (docs/templates-block.md "Page art").
- **Placeholders:** document_title, invoice_number (Draft before approval), invoice_title, invoice_date, invoice_due_date, invoice_job_number, invoice_quote_numbers, invoice_site_address, invoice_notes, invoice_payment_details, invoice_pay_reference, invoice_footer_note, invoice_subtotal, invoice_tax_total, invoice_total, tax_name, currency, the client_* ones, project_name, project_address, prepared_by_name and _email, plus the business's own.
- **Elements:** Bill to, Job (with job and quote numbers if wanted), Line items (columns, sections, heading row, rows, description width), Totals (lines, tax breakdown, highlight, the total's words, width), How to pay (bank details, reference, due date) and Notes.
- **Starters:** Standard invoice (the built-in layout, the default), Homeowner invoice, Builder invoice and Waves.
- **Which template:** each draft has a **Template** box (empty = the business's default). Approving freezes the template version in the snapshot, so changing a template never changes an approved invoice. A client's own preferred invoice template is later (Clients keeps one preferred template, for quotes).
- With Send with **Xero**, Xero emails its own PDF (your branding in Xero); Grid's template draws the PDF Grid keeps and shows.

## 8. Later

- Overdue reminder emails for Send with Grid.
- The client's private invoice link (`/i/<token>`), like a quote's.
- A client's preferred invoice template.
- Progress claims and deposits (docs/quotations-block.md §8), variations onto invoices.
- Credit notes. MYOB as a second connection, the same way as Xero.
