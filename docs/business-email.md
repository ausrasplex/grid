# Business email & web address: agreed design

Status: **agreed 30 Nov 2026. Parts 1 and 2 built.**

One Grid server should be able to serve several businesses properly. Each business sends quotes, invoices and alerts **from its own email** and shares links **on its own web address**, while the server admin keeps the things that belong to the machine.

## Server vs business

| Server (server admin) | Business (Owner, Settings › Business email) |
|---|---|
| Storage and clean-up, Backups, Plans & PDFs sharpness (they depend on the hardware), sign-up mode, security | Email server (SMTP host, login, From name and address) |
| **Server email** (Settings › Email): sign-in links, password resets, Wallet reminders, and the fallback for businesses without their own | Public link domain, e.g. `quotes.sparkyco.com.au` |
| Default Maps key | Optional own Maps key (later, mainly for the hosted site) |

## Decisions

- **Every email says who it's from** (`MailSender` in `@grid/core`): `app().mail.send(mail, { companyId })` for a business, `app().mail.send(mail, "server")` for Grid itself. `configured(sender)` takes the same.
  - **Business:** quotes (send, signing codes, signed copy, accepted and declined), invoices, handover links, asset faults, Not seen, "Do you still have it?".
  - **Server:** sign-in links, password resets, "Your Grid email was changed", and **Wallet** reminders (they belong to the person, not a business).
- **Until a business has its own email server**, its email goes through the server's as **"Sparky Co via Grid" <server address>** ("Grid" is the server's From name in Settings › Email). Reply-To is the email's own (usually the person who sent the quote), else the business's email from Branding, so replies never land in the server's inbox. The rule lives in `serverSenderHeaders()` (`packages/core/src/mail.ts`, tested).
- **One place builds links** (`packages/db/src/links.ts`):
  - `appUrl(path)`: the app address (`BETTER_AUTH_URL`) for people who sign in, e.g. "Open the quote" and Xero's sign-in return.
  - `publicUrl(path)`: `PUBLIC_LINK_BASE`, else the app address, for people without Grid: `/q/`, `/h/`, `/verify`, `/go` codes, Xero webhooks.
- **The core `sending` Block** holds the business's settings: **Settings › Business email** at `/sending` (permission `sending.email.manage`, Owners by default). It's core because Quotes, Invoices, Handover, Assets and Signatures all send. **Own email** and **Own domain** each switch on or off per business. Part 3 adds the web address to the same Block (the screen becomes **Email & web address** then).
- **Tables, not `Company.settings`:**
  - `CompanyEmail` (built): the same fields as the server's `EmailSettings`, password stored with `encryptSecret()`, plus `verifiedAt` and the email server's last answer (`lastError`, `lastErrorAt`).
  - `CompanyDomain`: `hostname` (unique, so Grid can find which business owns the address a request came in on), `companyId`, `verifyToken`, `verifiedAt`.
- **Business domains serve public pages only:** `/q/`, `/h/`, `/s/`, `/w/`, `/verify`, `/p/…` and `/api/public/…`. Anything else redirects to the app address, so signing in always happens in one place (Better Auth cookies and trusted origins stay simple).
- **When the business's own email is used:** only when it's switched on, filled in and **has worked** with the saved details (`verifiedAt`). **Save** logs in to the email server (nothing is sent); **Send test** sends a real email through the saved details. Either working sets `verifiedAt`. Changing the server, port, security, login, password or From address clears it until it works again; the From name can change freely. Until then, emails go "via Grid".
- **No quiet fallback once it's in use.** If the business's email server refuses an email, sending fails with its answer ("Your business's email server didn't send it: …") and the answer shows on Settings › Business email until an email goes through. A client never gets an email from a different address without anyone knowing.
- **A domain only shows its own business's links.** Each public page checks that the token's business is the domain's business, otherwise it shows a 404.
- **QR stickers and `/go` codes stay on the server or tag address,** never a business domain: printed stickers must outlive name and domain changes (`deployment-modes.md`).
- **The document seal stays the server's.** Its certificate is made once per server, so it keeps naming the server's public address.
- **No new environment variables.** `BETTER_AUTH_URL` and `PUBLIC_LINK_BASE` are the server defaults; business email and domains live only in the app.

## Setting up a domain (part 3)

1. The Owner types the hostname. Grid shows a TXT record (`_grid-verify.<hostname>` = token) and where to point the hostname.
2. **Self-hosted:** the server admin adds the hostname as a public hostname on the Cloudflare Tunnel; the business points a CNAME at it. **Hosted (later):** Cloudflare's custom hostnames do it automatically.
3. **Check now** looks for the TXT record and that the address reaches Grid. When both pass, the domain is turned on.

## Email deliverability

- With their own SMTP (Google Workspace, their web host), SPF and DKIM are handled by that provider.
- Some providers, especially Microsoft 365, are moving away from plain password logins for SMTP, so leave room for sign-in with Microsoft or Google, or an email API (Postmark, Resend), later.

## Build order

1. **Part 1 (built):** company-aware mail with the "via Grid" fallback and Reply-To; every send says who it's from; one `appUrl`/`publicUrl`.
2. **Part 2 (built):** `CompanyEmail`, Settings › Business email, Save's login check, Send test, Activity entries; `lib/mail.ts` uses the business's own server when it's working (one connection per business).
3. **Part 3:** `CompanyDomain`, TXT check, the proxy rule allowing only public pages, the business-matches-domain check, `publicUrl(path, companyId)` using the domain.
4. **Part 4:** the server admin's settings grouped under **Settings › Server**; the optional business Maps key.

### What part 1 built

- `MailSender` and `Mailer.send(mail, sender)` / `configured(sender?)` in `@grid/core`. Leaving the sender out of `send` won't compile, so a new email has to choose.
- `serverSenderHeaders()` and `fromHeader()` (`packages/core/src/mail.ts`), with tests. `fromHeader` drops quotes and line breaks from names.
- `apps/web/src/lib/mail.ts` reads the business's name and Branding email for business mail; the log line in development says who it was from.
- "Do you still have it?" is now one email per person **per business**, each from the business that owns the gear.
- `appUrl`, `publicUrl`, `appAddress`, `publicAddress` in `@grid/db` (tested) replace the copies in quotes, credentials, signatures (which re-exports `publicUrl` for Handover), Xero, route codes and the seal.

### What part 2 built

- The core `sending` Block (`blocks/sending`): `CompanyEmail` (migration `20261130120000_business_email`), Settings › Business email at `/sending` with the same provider picker as the server's Settings › Email, and `/api/sending/email` (GET, PUT, `POST /test`).
- The screen says where emails go from right now: **Working** (from their own address), **Not working yet** (with the email server's answer; emails go "via Grid" meanwhile) or **Off**. A failed real email shows under Working until one goes through.
- Rules in `blocks/sending/rules.ts` (tested): what needs checking again, when it's in use, the From name (blank = the business's name), the email server's answer kept short.
- `smtpTransport()` in the Block is now the one way Grid logs in to an email server; the server's own email (`apps/web/src/lib/mail.ts`) uses it too.
- Activity: "business email" updated, turned off and tested (never the password; only whether it changed).
- Deleting a business removes its email settings.

## Future (not v1)

- Sign-in with Microsoft or Google for sending, or an email API provider.
- Bounce and delivery tracking per business.
- A business-branded sign-in page on its own domain (hosted site).
