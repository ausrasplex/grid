# Worker Assets (My Assets)

A worker's **own** tools and gear: their drill kit, crimpers, multimeter, batteries. Kept apart from the business's **Company Assets** (`docs/assets-block.md`). The `workerassets` Block, core, at `/my-assets` (Settings › My Assets, beside the Wallet).

The plan agreed in the Grid project is `blocks/worker-assets-plan.md`. This doc is the record of what was built.

## Decisions

- **Separate from Company Assets.** Company Assets keep custody, faults, Do not use, inspections, the register and Not seen. Worker Assets have none of that.
- **Tied to the person, not a business.** `WorkerAsset.ownerUserId`, no `companyId`, like the Wallet's tickets. It stays with the worker when they leave a business or work for several. Everything is scoped to `ctx.userId`; no route needs a business picked (`requireCompany: false`).
- **No business can see them in v1.** Sharing chosen tools with a business is a Future Features Idea, not in the build scope.
- **No faults.** The owner already knows what's wrong with their own gear.
- **Core (`required: true`)**, like the Wallet: it's the person's, so a business can't switch it off.
- **Simpler than Company Assets:** a fixed list of categories (`categories.ts`) instead of categories with their own fields.
- **Make is typed, not a Materials brand.** Materials brands belong to a business (changed from the plan while building, since a worker's tool has no business).
- **Files are stored against the business picked when they're added**, as the Wallet's card photos are (`/api/files` needs one). Only the owner can open them (`fileAccess` → `canReadMyFile`).

## What it has (from Docket's Fixtures)

- **Details:** name, category, make, model, serial, product page, where bought, bought, warranty ends (+1/+2/+3/+5 years), price paid, replacement cost, photo, notes. Numbered per worker ("Tool No. 12").
- **Parts** (`partsEnabled`): batteries, charger, case, each with make, model, serial, warranty and photo. Stays on while it has any.
- **Works with** (`WorkerAssetLink`): two of your own tools used together, stored once per pair and shown on both.
- **Lent to:** a person (free text), lent on and due back, Given back, and the history (`WorkerAssetLoan`). Late back shows on the list and in Home's Needs attention.
- **Service** (a switch, `serviceEnabled`, off by default; adding a routine turns it on): routines with "every X months" and must pass, a log with pass or fail, who did it and the test & tag colour. Due and Overdue chips; Home's Needs attention lists a test due within 30 days or overdue. Your own reminders: nothing is blocked and no business is told.
- **Prices** (ported from Docket's `lib/prices.ts` and `lib/price-fetch.ts`): shop pages checked about once a week by the job `workerassets.prices` (every 30 minutes, a few due pages at a time, 4 seconds apart). History rows only when the price changes; lowest and highest; a jump under 40% or over 2.5× is held for one more check. The server never fetches private network addresses. **Replacement cost follows the cheapest price** is a switch.
- **Manuals, links and documents:** files or links, on the whole tool or one part, shown inside Grid (PDF page pictures in the cache). **Duplicate** gives copies one `docSetId`: manuals, warranties and links are shared, receipts and photos stay per copy.
- **Archive** (off the list, history kept, tag still works) and **Delete** (files go now, tag stops working).

## QR tags

- Every tool gets a `RouteCode` (`blockId` workerassets, `entityType` WorkerAsset, no `companyId`). **New tag** revokes it and makes another.
- **The owner scanning it** opens the tool (`routeTargets`).
- **Anyone else** gets the public page `/p/workerassets/tag/<code>`: the tool's name and number, and what the owner chose in **Tag settings** (`/my-assets/settings`): their name, a phone number to ring, a message. Signed out, `/go/<code>` goes there through the new manifest field **`publicRouteTargets`** (core); signed in as someone else, the tool's page sends them there.
- **Printing** uses the same label paper and sticker drawing as Company Assets. `sticker-layouts.ts` and `sticker-document.tsx` moved to the core `templates` Block for this; the sticker says "Tool No." and the worker's name. Custom layouts and Move everything stay a business thing (Company Assets).

## Files

`blocks/workerassets/`: `schema.prisma`, `service.ts` (tools, parts, works with, loans, documents, duplicate, tag, settings), `servicing.ts`, `prices.ts`, `price-reading.ts` (tested), `dates.ts` (tested), `stickers.ts`, `viewer.ts`, `routes.ts`, `ui/`.

## Future Features Ideas (not in build scope)

- **Share with a business:** a worker shows chosen tools (and their test & tag status) to a business they work for, so a Foreman can check them on site.
- **Move to Company Assets** (or back) when a worker sells a tool to the business.
- Spares and consumables (Docket's Spares), and an insurance export of the worker's own tools.
- Reminder emails before a test is due (Home's Needs attention covers it for now).
