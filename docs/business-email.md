# Business email & web address: agreed design

Status: **agreed 30 Nov 2026. Parts 1 and 2 built. Web addresses changed 10 Dec 2026 (a business's own address is a full sign-in address, locked to that business) and built. Screens renamed and regrouped 12 Dec 2026 and built (see "Settings layout").**

One Grid server should be able to serve several businesses properly. Each business sends quotes, invoices and alerts **from its own email** and shares links **on its own web address**, while the server admin keeps the things that belong to the machine.

## Settings layout (decided and built 12 Dec 2026)

| Where | What's there | Who |
|---|---|---|
| **Settings › Business › Domain & mail server** (`/sending`, group Company) | The business's email server (SMTP) and its web address | Owners (`sending.email.manage`, `sending.address.manage`) |
| **Settings › Emails** (a new Settings group) | **Email templates** (`/templates/emails`), **Signatures** (`/templates/signatures`, `docs/templates-block.md` "Signatures") and **Email tracking** (`/sending/tracking`, moved off the mail server page) | Owners; Signatures can be seen by anyone with `templates.view` |
| **Settings › Server** | The server admin's settings (Part 4) | Server admin |

- **Why "Domain & mail server":** it names exactly the two things on the screen. Under the business's card it's clearly the business's own, not the server admin's, and "mail" stops an Owner thinking it's where Grid itself runs.
- **Why tracking moved:** it's about what client emails do, not how they're sent, so it sits with Templates and Signatures. The mail server page links to it.
- The route stays `/sending` and the Block stays `sending`; Email tracking keeps its API (`/api/sending/tracking`) and permission. `SETTINGS_GROUPS` in core gained "Emails" (after Company).
- Older names below ("Settings › Business email", "Settings › Email & web address") are what the screen was called when each part was built.

## Server vs business

| Server (server admin) | Business (Owner, Settings › Business › Domain & mail server) |
|---|---|
| Storage and clean-up, Backups, Plans & PDFs sharpness (they depend on the hardware), sign-up mode, security | Email server (SMTP host, login, From name and address) |
| **Server email** (Settings › Email): sign-in links, password resets, Wallet reminders, and the fallback for businesses without their own | Web address for Grid, e.g. `app.sparkyco.com.au` (see "Web addresses") |
| Default Maps key | Optional own Maps key (later, mainly for the hosted site) |

## Decisions

- **Every email says who it's from** (`MailSender` in `@grid/core`): `app().mail.send(mail, { companyId })` for a business, `app().mail.send(mail, "server")` for Grid itself. `configured(sender)` takes the same.
  - **Business:** quotes (send, signing codes, signed copy, accepted and declined), invoices, handover links, asset faults, Not seen, "Do you still have it?".
  - **Server:** sign-in links, password resets, "Your Grid email was changed", and **Wallet** reminders (they belong to the person, not a business).
- **Until a business has its own email server**, its email goes through the server's as **"Sparky Co via Grid" <server address>** ("Grid" is the server's From name in Settings › Email). Reply-To is the email's own (usually the person who sent the quote), else the business's email from Branding, so replies never land in the server's inbox. The rule lives in `serverSenderHeaders()` (`packages/core/src/mail.ts`, tested).
- **One place builds links** (`packages/db/src/links.ts`):
  - `appUrl(path)`: the app address (`BETTER_AUTH_URL`) for people who sign in, e.g. Wallet reminders.
  - `appUrlFor(companyId, path)` (`packages/db/src/business-addresses.ts`): the business's own web address when it has a checked one, else `appUrl`. Used for that business's team: "Open the quote" and Xero's sign-in return.
  - `publicUrl(path)`: `PUBLIC_LINK_BASE`, else the app address, for people without Grid: `/q/`, `/h/`, `/verify`, `/go` codes, Xero webhooks.
- **The core `sending` Block** holds the business's settings: **Settings › Business email** at `/sending` (permission `sending.email.manage`, Owners by default). It's core because Quotes, Invoices, Handover, Assets and Signatures all send. **Own email** and **Own domain** each switch on or off per business. The screen is now **Settings › Email & web address**; the web address has its own permission, `sending.address.manage` (Owners by default).
- **Tables, not `Company.settings`:**
  - `CompanyEmail` (built): the same fields as the server's `EmailSettings`, password stored with `encryptSecret()`, plus `verifiedAt` and the email server's last answer (`lastError`, `lastErrorAt`).
  - `CompanyDomain` (built): `hostname` (unique, so Grid can find which business owns the address a request came in on), `companyId`, `verifyToken`, `verifiedAt`, `lastCheckedAt`, `lastError`. One per business for now; the table allows more later.
- ~~Business domains serve public pages only.~~ **Changed 10 Dec 2026:** a business's own address is a full Grid address for its team, locked to that business. See "Web addresses" below.
- **When the business's own email is used:** only when it's switched on, filled in and **has worked** with the saved details (`verifiedAt`). **Save** logs in to the email server (nothing is sent); **Send test** sends a real email through the saved details. Either working sets `verifiedAt`. Changing the server, port, security, login, password or From address clears it until it works again; the From name can change freely. Until then, emails go "via Grid".
- **No quiet fallback once it's in use.** If the business's email server refuses an email, sending fails with its answer ("Your business's email server didn't send it: …") and the answer shows on Settings › Business email until an email goes through. A client never gets an email from a different address without anyone knowing.
- **A domain only shows its own business's links.** Each public page checks that the token's business is the domain's business, otherwise it shows a 404. (Still to build, with client links on the business's address.)
- **QR stickers and `/go` codes stay on the server or tag address,** never a business domain: printed stickers must outlive name and domain changes (`deployment-modes.md`).
- **The document seal stays the server's.** Its certificate is made once per server, so it keeps naming the server's public address.
- **No new environment variables.** `BETTER_AUTH_URL` and `PUBLIC_LINK_BASE` are the server defaults; business email and domains live only in the app.

## Web addresses (decided 10 Dec 2026, built)

One Grid container, several addresses: `app.domain1.com` and `app.domain2.com` both reach the same Grid, and each business's team uses its own.

- **Locked to the business.** On a business's checked address, only people in that business (or invited to it) can sign in, and only that business opens there: the business switcher sends other businesses to their own address (else the server's), `POST /api/session/company` refuses another business, and the active-company cookie is ignored. `RequestContext.addressCompanyId` says when a request came in on one.
- **One login per person.** Accounts stay server-wide: someone in two businesses uses the same email and password at both addresses. Each address keeps its own sign-in (cookies belong to the address), so being signed in at one doesn't sign you in at the other.
- **Who's turned away, and how.** Signing in (password or sign-in link) with an email that isn't on the team: "This address is only for <Business>'s team…" (the same words for an unknown email, so nothing is given away). A password reset asked for there by someone outside the business sends nothing, and the screen still says "if it has an account". No new accounts on a business's address (sign-up and Set up my own business are hidden and refused); new businesses are set up at the server's address. Someone who leaves or is removed counts as signed out on that address straight away.
- **The sign-in screen shows the business's logo** (decided 13 Dec 2026). On a business's own address the sign-in card has its **business picture** (Settings › Business details, made from the Branding logo until one is uploaded) at the top, and the heading is plain **Sign in**, without the business's name (that's the logo's alt text). Grid's own mark and "One Grid. Built Block by Block." stay above the card. No picture, no logo: just Sign in. The picture is served to people not yet signed in by `GET /api/pictures/address/<file>.jpg`, which only answers with the current picture of the business whose address the request came in on (the business comes from the address, never the link). On the server's address nothing changes.
- **The server's address is unchanged.** `BETTER_AUTH_URL` is still where everyone can sign in and switch between their businesses, and the server admin works. Addresses Grid doesn't know (a LAN IP, `TRUSTED_ORIGINS`) still act as the server's address, as before.
- **Links.** Team links for a business use its address (`appUrlFor`): "Open the quote" in accepted and declined emails, Xero's redirect URI and Connect, and join links on Members. Sign-in links and password resets use the address they were asked for on (Better Auth builds them from the request). Client links (`/q/`, `/h/`, `/i/`, tracking) still use the server's public address for now.
- **Xero.** Each business's Xero app needs the redirect URI Settings › Xero shows, which is on the business's address once it has one. A business that adds an address after connecting Xero keeps working (refreshing doesn't use it), but must add the new redirect URI in its Xero app before it connects again. Connect starts on the same address, so the sign-in cookie is there when Xero sends them back.
- **How Better Auth knows.** `baseURL` is the dynamic form: `allowedHosts` (the server's host plus every checked business address), `fallback` = `BETTER_AUTH_URL`, and `protocol` = the server's own http or https. Better Auth reads that same list on every request, so `refreshSignInAddresses()` (`apps/web/src/lib/auth.ts`) changes it in place before each `/api/auth` request and session check. Business addresses are also trusted origins this way. The list is kept 30 seconds (`businessAddresses()` in `@grid/db`); a change on this server clears it at once, other containers catch up within 30 seconds.
- **No separate proxy container.** Considered 10 Dec 2026: a reverse-proxy container could route the names, but Grid still has to know which address belongs to which business (to lock sign-in and build links), so the list would be kept in two places. The list stays in Grid; the Cloudflare Tunnel (or proxy) only passes traffic. A later idea: Grid adds the tunnel's public hostname itself through Cloudflare's API.

### Starting a new business (decided and built 10 Dec 2026)

How a new Owner gets going on a self-hosted, invite-only server, from nothing to their own address:

1. **Invite a new Owner** (server admin, Settings › Accounts & devices): their email and, if known, name. Grid makes a `/start/<token>` link (`OwnerInvite`, core schema) on the server's own address, emails it through the server's email when that's set up, and always shows it to copy or share by text. It works once, for 14 days; **New link** replaces it, **Cancel** stops it, and a new invite to the same email cancels the one waiting. It never puts them in a business the admin runs. Every invite, new link, cancel and use is in the audit log ("Owner invite").
2. **The link** (`/start/<token>`, `POST /api/session/start`): new to Grid, they type their name and a password and are signed in; Grid already knows them (a password, or in a business), they sign in first and tap **Set up my business**; signed in as someone else, they're asked to sign out. Then **Set up your business**. On a business's own address the link points them to the server's address instead.
3. **Set up your business**, as before, then the optional last step **Got your own web address?**: **Add it now** goes to Settings › Email & web address › Web address; **Later** goes where setup always went (Home, or Members for a team). It says the server's admin adds the address on their side too.
4. **Add the address**, then sign in there once (each address keeps its own sign-in).

`SIGNUP_MODE=open` (the hosted site, later) doesn't need step 1: anyone signs up and goes straight to Set up your business.

### Setting up a web address

1. The Owner types the address in **Settings › Email & web address › Web address** (`checkHostname()` tidies it: no IP addresses, nothing after the name, not the server's own). Grid shows a TXT record (`_grid-verify.<hostname>` = token) and where to point the address.
2. **Self-hosted:** the server admin adds the hostname as a public hostname on the Cloudflare Tunnel, going to Grid the same way as the server's address; Cloudflare adds the CNAME when the domain is on the same account. **Hosted (later):** Cloudflare's custom hostnames do it automatically.
3. **Check now** looks for the TXT record, then opens `<address>/api/public/sending/address/<token>`, which only this Grid answers yes to. When both pass, it's in use. A later failed check is shown but doesn't switch off an address that's working (a DNS hiccup mustn't lock the team out). **Change** replaces the address (the old one stops at once); **Remove** stops using it. Every add, check and remove is in Settings › Activity ("web address").
4. Business addresses use the server's http or https (`addressProtocol()`): https behind the Tunnel, or plain http when trying Grid out at home (a port is allowed then, e.g. `app.one.localhost:3000`).

## Email deliverability

- With their own SMTP (Google Workspace, their web host), SPF and DKIM are handled by that provider.
- Some providers, especially Microsoft 365, are moving away from plain password logins for SMTP, so leave room for sign-in with Microsoft or Google, or an email API (Postmark, Resend), later.

## Build order

1. **Part 1 (built):** company-aware mail with the "via Grid" fallback and Reply-To; every send says who it's from; one `appUrl`/`publicUrl`.
2. **Part 2 (built):** `CompanyEmail`, Settings › Business email, Save's login check, Send test, Activity entries; `lib/mail.ts` uses the business's own server when it's working (one connection per business).
3. **Part 3:** `CompanyDomain`, TXT check, sign-in on the business's address locked to the business, team links on it (**built 10 Dec 2026**, see "Web addresses"). Still to do: the business-matches-domain check on public pages and `publicUrl(path, companyId)` using the domain for client links.
4. **Part 4:** the server admin's settings grouped under **Settings › Server**; the optional business Maps key. (The 12 Dec 2026 regroup, Domain & mail server and Settings › Emails, is built: see "Settings layout".)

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

## Email tracking (built, Dec 2026)

Agreed 1 Dec 2026: Grid records when a client opens an email from the business, and when they open a link in it.

- **Both signs, shown differently.** **Opened** = the invisible picture loaded. Handy but not proof: Apple Mail loads pictures by itself when the email arrives, Gmail loads them through its own servers, and Outlook often doesn't load them at all. **Link opened** = someone opened a link in the email, the surer sign; the screens say **Viewed** for it. The quote's own "The client opened it" (`Quote.viewedAt`, set when the `/q/` page loads) is unchanged.
- **Which emails:** every business email to a client. Quotes (each revision), signed copies, signing codes, invoices (Send with Grid) and handover links. Team alerts and Grid's own emails (`"server"`) are never tracked.
- **How a Block asks for it:** add `track: { blockId, recordId, kind, projectId?, sentById? }` to the mail. `kind` is plain words ("Quote Q-1040 Rev A", "Signing code"). Signing codes are tracked against the signing request's `blockId` and `refId`, so they show on the quote.
- **Emails drawn from a template** (Settings › Email templates, Dec 2026, `docs/templates-block.md` "What the email build made") bring their own HTML: its web links go through Grid and the picture goes before `</body>` (`trackHtml()`, tested); the links stored are the text's, then any only the HTML has (`allLinks()`).
- **The email itself:** the plain text goes exactly as the Block wrote it. Tracked emails also get an HTML version made from that text (`htmlFromText()` in `blocks/sending/tracking-rules.ts`, tested): the same words and spacing, each link going through `/api/public/sending/l/<token>/<n>` first, and a 1×1 GIF from `/api/public/sending/o/<token>` on the end. Links only ever go to the web links stored when it was sent (no open redirect); the picture always answers with the GIF, known token or not.
- **Link checkers** (added 1 Dec 2026). Work email systems (Microsoft's Safe Links, Mimecast, Proofpoint…) open links themselves before the client sees the email. A delay doesn't help (the visit still arrives), so two things do:
  1. **Clicks are recorded from the browser.** `GET /l/<token>/<n>` is a tiny "Opening…" page that sends `POST /l/<token>/<n>` (a beacon) and goes straight on to the real link; without scripts it goes on after 3 seconds, unrecorded. Checkers that only fetch the address never count.
  2. **What still looks like a checker is kept but marked** (`checkerReason()` in `tracking-rules.ts`, tested), in this order: not a normal browser (no device, or a script, crawler, previewer or headless browser); the address's reverse DNS name is Microsoft's, Google's, Mimecast's, Proofpoint's, Barracuda's, Symantec's or Amazon's servers; clicked within a minute of sending; another link in the same email clicked within 2 seconds. Marked clicks are shown greyed with **Probably a link checker** and the reason, count in `checkerCount` instead of `linkCount`, never make an email **Viewed**, and go in Activity as "Client email: checked by link checker" with "Link checker (<client>)" as who.
  It isn't perfect: a checker that runs a full browser from an ordinary address more than a minute after sending will look like the client. The reverse DNS name is kept on each click (`SentEmailView.hostname`) so it can be checked by eye.
- **The privacy switch** (added 1 Dec 2026): **Settings › Business email › Email tracking**, per business, on unless the Owner turns it off (`CompanyEmail.trackClientEmails`, `GET`/`PUT /api/sending/tracking`, permission `sending.email.manage`). Off: emails to clients go plain (no picture, links untouched, no `SentEmail` row) and nothing is recorded, including opens and clicks on emails sent while it was on; the picture and links still work for the client. Switching it is an Activity entry ("Email tracking: switched on/off").
- **Recorded:** `SentEmail` (one per email: to, subject, kind, the record, its links, first/last opened, counts) and `SentEmailView` (each open or click, with IP and device). **Every link click is kept** with its date, time and IP address. The picture from the same device again within 10 minutes counts once (mail apps load it over and over). The row is made just before sending and removed if sending fails, so a record never shows an email the client didn't get. Nothing is tracked when no email server is set up (nothing leaves).
- **Where it shows:** an **Emails** card on the quote and the invoice (`EmailTrail` from `@grid/block-sending/trail`, data from `emailTrail()` added to each Block's own GET, so it follows that record's permissions). Tap an email for **Link clicks** (every one: date, time to the second, IP address, device, network name, the link, link checkers greyed with why) and **Opens** (the latest 25).
- **Settings › Activity:** **every link click** (link checkers' marked) is an entry ("Client email: link opened", with its time, IP and device), and the **first** open ("Client email: opened"), with the client's email address as who did it (`client` in the details). Later picture opens are kept on the email only, so the log isn't flooded.
- **Activity is searchable** (Dec 2026): a search box finds rows where every word matches the details (names, numbers, email addresses), the plain words the log shows ("photo", "returned"), the part of Grid, the person or the IP address. Still only that business's activity (plus your own account changes).
- **Clean-up:** a deleted job takes its tracked emails (`purgeProject`); a deleted business takes them all.

## Future (not v1)

- Sign-in with Microsoft or Google for sending, or an email API provider.
- Bounce and delivery tracking per business.
- Tracking on reminder emails once there are any.
- A fully business-branded sign-in page on its own domain (hosted site): its colours and no Grid header. The logo on the sign-in card is built (see "Web addresses").
