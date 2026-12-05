# Materials and the handover sheet: design

Status: **decided Nov 2026. Part 1 (Materials) built; the Handover Block is next.** The PDF (§3) follows the owner's example: a printed, spiral-bound "Fixtures + Finishes Schedule" (cover page with a drawing of the house, then a ruled table per trade).

**Who makes what.** That example is a **builder's** schedule: every trade on the house in one book, and each trade with its own columns (lighting has Product, Colour/finish/size, Qty; paint has Walls, Trims, Ceiling per room). Grid gets there in two steps:

- **Now:** a trade business makes the schedule for **its own work**. For a sparky that's one trade, set out **room by room**, each room with its own materials.
- **Later (phase 8, multi-company jobs):** each company on a builder's job shares its section up the contract chain, and the builder's schedule combines them, every trade keeping its own columns. Nothing in the trade's own schedule changes for that; the fields below are stored now so it can.

Two parts:

- **Materials** (`materials`, **core**, `required: true`): the business's own list of the things it installs. Photo, name, brand, model, finish, trade and family. Quotes, the handover sheet and later Blocks (Assets, the product catalogue) all use the same list, the way jobs and quotes share Clients.
- **Handover** (`handover`, optional, in the Store): each job's list of what was installed and in which rooms, printed as a landscape PDF for the client at the end of the job.

## 1. Materials (core)

- **One material = one thing you can point at.** "Iconic double switch, White" and "Iconic double switch, Black" are two materials, each with its own photo and model number.
- **Families** link materials that are the same item in different finishes ("Iconic double switch"). A material's page shows the rest of its family, and on a job's list you can **swap finish** to another material in the same family in one tap. A family is optional.
- **Fields:**
  - **name**, the full product description ("Masson Accent Minitrim Adjustable LED Dimmable Downlight");
  - **item type**, the short word the client knows ("Downlight", "Wash light", "Step light", "Double GPO"; suggested from types already used, any words fine);
  - **brand** (the business's Brands list, moved here from the price list) and **model** / manufacturer code;
  - **colour / finish** ("White with warm white bulb", "Matt black"; suggested from finishes already used) and **size** ("90 mm cut-out"), both optional;
  - **link**, the product's web page (spec sheet, the maker's page);
  - **trade**, **family**;
  - **picture:** one main photo (a `StoredFile`), or a **colour swatch** (a colour picked or typed as a hex code) for paint and other finishes with no product photo;
  - **notes** (shown on the handover sheet when wanted, e.g. "IP44");
  - `deletedAt`.
- **Trade** uses the same trades as the plan icons (Electrical, Data & comms, Plumbing, HVAC, Fire, Security, Gas, Solar & batteries) plus **Other**. It decides the material's group on the handover sheet.
- **Where it lives:** Settings › Materials (`/materials`), a list with search, a trade filter and a brand filter, like the price list. Add or edit a material in a sheet; take or pick the photo there.
- **Adding on the fly:** anywhere a material is picked (price list, a job's handover list), "Add a new material…" opens the same sheet with the typed name filled in.
- **Unique:** Grid warns when a new material has the same brand, model and finish as one already in the list ("Already in Materials: open it?"), but doesn't block it.
- **Permissions:** `materials.view`, `materials.manage`. Owner and Foreman: both. Employee and Viewer: view.
- **Stored for later now:** `catalogueModelId?`, the link to the server-wide product catalogue planned in `documents-block.md` (Manufacturer → Family → Model). Unused until that's built.

### The price list adds the money

- A price list **material** item now points at a material (`PriceItem.materialId`) and takes its name, brand and photo from it. The price list keeps what's about buying and selling: cost, sell, markup, unit, tax code, supplier and supplier code.
- **Labour** items stay in the price list only (labour isn't a material).
- **Moving existing data:** the migration makes a material for each existing material item (name, brand) and links them. `PriceBrand` becomes the Materials Brands list (same ids, so nothing is lost). Quotes already sent keep their own copies of line text, as now.
- In the price list, adding a material item starts from "Pick a material" (or "Add a new material…").

## 2. The job's handover list (Handover Block)

- A **Handover** section on the job page (and its own page, `/handover/<job>`) lists what's installed, **grouped by trade, then by room**.
- **Each line:** a material, a room, a quantity (optional), and a note for this job ("Dimmer on the left").
- **Rooms are typed per line** (Kitchen, Ensuite, Garage…), suggesting rooms already used on that job. Lines with no room go under **General** in their trade. When Grid gets zones inside levels (`stage-2-projects.md`), rooms can move onto them.
- **Each room on its own page** is a switch per job (§3).
- **Show quantities** is a switch per job: on, the list and the PDF have a Qty column; off, they don't. The quantities stay stored either way.
- **Cover:** a switch, the title for this job, and the cover picture (one of the job's photos, or upload one).
- **Where lines come from (a mix):**
  - **Pick from Materials** (search, or by trade and brand), or "Add a new material…".
  - **Bring in from plans:** plan icon numbers whose price list item is linked to a material come in with their counts per level. Room is left blank to fill in. Running it again shows what changed ("Plans now have 26, the list has 24: Update?") and never overwrites lines changed by hand.
  - **Bring in from the accepted quote:** quote lines from price list items linked to a material.
- **Sort:** trades in the fixed order above; rooms in the order you drag them (first used first, by default); items by name within a room.
- **Permissions:** `handover.view`, `handover.edit`, `handover.share`. Owner and Foreman: all three. Employee: view and edit. Viewer: view. While solo, it's just you.
- Every change writes the audit log (entity `HandoverItem`, `HandoverSettings`).

## 3. The handover PDF

Modelled on the owner's example (a builder's printed "Fixtures + Finishes Schedule"): plain white paper, black ruled table, small capitals for headings, centred text. It reads well printed and bound.

- **Landscape A4**, built with `renderPdf(await toHtml(<Doc/>))` and the business's Branding (templates Block), like quotes. Shown in the app with `PageViewer` (never a new tab), with **Download** and **Email to client**.
- **Cover page** (a switch per job, on by default):
  - the title, "Fixtures & Finishes Schedule" by default, changeable per business (in the Handover settings) and per job;
  - the job name and site address ("Warrawee – Le Roy"), the client;
  - a **cover picture**, picked from the job's photos or uploaded (a photo of the house, or the designer's front elevation); none leaves the space empty;
  - the business logo (top right), web address (bottom left) and **Date prepared** (bottom right, e.g. "20 July 2025").
- **Sections and rooms.** The list is grouped by trade, then by room. Every page has a header block:
  - **JOB:** the job name and address;
  - **SECTION:** the trade ("Lighting & Electrical"). The trade's printed name can be changed per business (e.g. Electrical prints as "Lighting & Electrical").

  For a single-trade business (the usual case now) that's one section, and the **rooms are the groups**. Each room is a full-width divider row across the table ("KITCHEN", "ENSUITE"), with its own materials under it. **Each room on its own page** is a switch per job (off by default: rooms follow on). Lines with no room come first, under **GENERAL**. When the list has more than one trade, each trade starts on a new page.
- **Columns belong to the trade.** Each trade has its own column layout, defined in code (`handover/columns.ts`), so trades can differ as in the builder's example. Now every trade uses the **product layout** below; finish layouts such as paint (Walls / Trims / Ceiling per room) are added when a trade needs them. A business can hide the optional columns (Link, Notes) per trade in the Handover settings.
- **The product layout:**

  | Item | Image | Product | Colour / finish / size | Qty* | Link | Notes |
  |---|---|---|---|---|---|---|
  | Downlights | photo | Beacon Lighting – Masson Accent Minitrim… (brand – name, model underneath) | White with warm white bulb | 12 | LINK | |

  - **Item** is the item type; **Image** the photo or the colour swatch, fitted in a box about 40 mm wide; **Product** is brand – name, with the model on the next line.
  - *Qty only when Show quantities is on. A line with no quantity prints **TBC**.
  - **Link** prints "LINK" and opens the material's web page when the PDF is tapped or clicked; empty when there's no link.
  - **Notes** is the job line's note, then the material's notes. The column is left out when no line in the PDF has one.
  - A row never splits across pages. When a room runs onto the next page, its divider repeats as "KITCHEN (continued)", and the column headings repeat on every page.
- **Bottom of each page:** page x of y, business name and phone.
- The PDF is made on request and kept in `cacheRoot()` until the list changes.

### The client's link (decided Nov 2026)

Clients can open and download their handover sheet themselves, without Grid: a private link, `/h/<token>`, made the same way as plan share links (`plans-block.md`, "Sharing plans").

- **Made from the job's Handover section** (Share with client) by anyone with `handover.share` (Owners and Foremen by default). **Email to client** sends this link (with the PDF attached too), and **Copy** gives it for a text message.
- **What they see:** the business's logo and details, the job and site address, and the list as on the PDF (by trade, then room, with photos), on a page that suits a phone. **Download PDF** gets the same landscape PDF. Nothing to change.
- **Always the current list.** Changes after sharing show on the link; the page says when it was last updated.
- **It keeps working after the job is archived**: handover is usually the end of the job, and clients look things up years later (which downlight, what finish to match). It's built from the materials' photos (originals), not the job's dropped viewing copies.
- **How long it works:** no end by default; 30 or 90 days, or 1 year, can be picked instead.
- **It stops working** when it's turned off (for good; make a new one to share again), runs out, when the job or the business is deleted, or when the business turns the Handover Block off. Anything wrong shows the same "This link isn't working" page.
- **Managing:** the link shows when it was last opened and how many times, with Copy and Turn off.
- **Data:** `HandoverShare`: `companyId`, `projectId`, the token stored hashed (to find it) and encrypted (to show the link again), `clientId?`, `expiresAt?`, `revokedAt?`, `lastOpenedAt?`, `openCount`, `createdById`, `createdAt`. Public API at `/api/public/handover/h/<token>/…` checks the token on every request and only reaches that job's handover list, its PDF and its materials' photos. Making and turning off a link go in the activity log.
- **Later:** a QR code on the printed PDF that opens the link.

## 4. Data

- `MaterialBrand` (was `PriceBrand`): `companyId`, `name`, `deletedAt`.
- `MaterialBrand`: `companyId`, `name`, `logoKey?` (Settings › Brands), and (decided Nov 2026, for Assets) the maker's `website?`, `supportUrl?`, `supportPhone?`, `supportEmail?`, `notes?`, set once on the brand card of any asset of that make (`PUT /api/materials/brands/<id>/support`, `materials.manage`). Typing a new make on an asset adds the brand (`brandForName`).
- `MaterialFamily`: `companyId`, `name`, `brandId?`, `deletedAt`.
- `Material`: `companyId`, `name`, `itemType?`, `brandId?`, `familyId?`, `model?`, `finish?`, `size?`, `link?`, `trade`, `photoFileId?`, `swatch?` (hex colour), `notes?`, `catalogueModelId?`, `createdAt`, `updatedAt`, `deletedAt`.
- `PriceItem.materialId?` (quotes).
- `MaterialFavourite`: `companyId`, `userId`, `materialId` (§7, each person's own).
- `HandoverItem`: `companyId`, `projectId`, `materialId`, `trade` (copied from the material when added, so a builder's combined schedule can group it later), `room?`, `qty Decimal?`, `note?`, `source` (`MANUAL | PLANS | QUOTE`), `sourceRef?` (the icon number or quote line it came from), `editedByHand Boolean`, `sort`, `createdAt`, `updatedAt`.
- `HandoverSettings` (per job): `projectId`, `companyId`, `showQty Boolean @default(true)`, `roomPerPage Boolean @default(false)`, `roomOrder String[]`, `cover Boolean @default(true)`, `title?` (blank uses the business's), `coverFileId?`.
- `HandoverCompanySettings` (per business): `companyId`, `title` (default "Fixtures & Finishes Schedule"), `tradeNames Json` (printed names per trade), `tradeColumns Json` (hidden optional columns per trade).
- `HandoverShare` (§3, the client's link).
- Clean-up hooks: Materials `purgeCompany` and `companyUsage` (photos); Handover `purgeProject`, `purgeCompany`, and `jobStorage` for its cached PDFs.

## 5. Build order

1. **Materials core:** the list, brands and families, photos; the price list moved onto materials, with the data migration. **Done**, see "What part 1 built".
2. **Handover Block:** the job's list (pick, rooms, quantities switch, swap finish), the landscape PDF, and the client's link. **Done**, see "What part 2 built".
3. **Bring in from plans and from the accepted quote.** **Done**, see "What part 3 built".
4. **Costs, categories and supplier price lists** (§6). **Done**, see "What part 4 built".
5. **Markups off the price list** (§6, "Still to decide"): material lines priced from Materials' cost plus a markup from the line, Kit, quote, job or business. Not built.

### Brands page (decided Nov 2026, UI Tweaks)

Brands used to be a card at the top of Settings › Materials with an "Add brands" sheet, which made them look like a part of materials only and asked for brands before materials. But materials, the price list and assets all use the one Brands list, and an asset's brand carries the maker's support details. So brands have their own page.

- **Settings › Brands** at `/brands`, beside Materials in the Business card (menu `materials.brands`, icon `tag`, `materials.view` to see, `materials.manage` to change). Still part of the core Materials Block: no new Block or permission. The page is drawn at `/materials/brands` and shown at `/brands` by a rewrite in `next.config.ts`, like `/sites/<site>`.
- **Each brand** is a row with its **logo** (or its initials), name and "12 materials · clipsal.com". Tap it, or **Edit** in its ⋯ menu, for one sheet with the logo, name, website, support site, support phone and email, and notes. **Remove** hides it (`deletedAt`); its materials stay, without a brand. The header button just says **Add**. A search box shows once there are more than 8.
- **Logos** (`MaterialBrand.logoKey`) are square pictures like client logos, kept whole: `pictures/brands/<companyId>/…`, served by `/api/pictures/brands/…` to anyone in the business (a maker's logo isn't private), changed with `POST`/`DELETE /api/pictures/brand/<id>` (`materials.manage`). The storage sweep knows them; deleting a business removes them. An asset's brand card shows the logo too.
- **Brand names get capital first letters** when saved, like client and business names ("clipsal" → "Clipsal", "HPM" kept), from the form, the material sheet's "Add a new brand…" and a make typed on an asset.
- **Settings › Materials** keeps the brand chips to filter by, with **Edit** going to Settings › Brands. With no brands yet the chips don't show. Adding a brand while adding a material or an asset works as before.
- Routes: `POST /api/materials/brands/details` and `PUT /api/materials/brands/<id>/details` save the name and details together (`saveBrandDetails`); `listBrands` now returns each brand's logo and details.

### What part 1 built (Nov 2026)

- **The `materials` Block** (`blocks/materials`, core): Settings › Materials at `/materials` (icon `package`), with search (name, type, brand, model, finish, family), trade chips (only trades in use) and brand chips with **Edit brands**. Each material has its own page, `/materials/<id>`, with its details, picture and **Other finishes** (the rest of its family).
- **The material form** (`MaterialSheet`): Photo or Colour (a colour picker plus a typed code), name, item type, trade (starting with the business's own trade, `tradeForCompany`), brand (with "Add a new brand…"), model, colour / finish, size, family, link (typed without `https://` is fine) and notes. Item types, finishes and families are suggested from what's already used. A family is found by name or made. Saving a material that has the same brand, model (or name, without one) and finish as another shows "Already in Materials" with **Open it** and **Save anyway**.
- **Removing a material** hides it from the list and pickers; it keeps its photo for price list items and jobs that use it. Its photo is readable by anyone in the business with `materials.view`.
- **Routes** at `/api/materials`: list (`q`, `trade`, `brand`, `family`), `suggestions`, `same`, `brands` (moved from `/api/quotes/brands`), and a material by id. Events: `materials.changed` (`MaterialChangedEvent`) when a material is saved.
- **For other Blocks:** `@grid/block-materials` (`listMaterials`, `materialsById`, `materialIdsMatching`, `requireMaterial`, `listBrands`, trades and words) and `@grid/block-materials/components` (`MaterialPicker`, `MaterialSheet`, `MaterialPicture`, `BrandChips`).
- **The price list:** a material item picks its material (**Pick a material**, with "Add a new material…" for anyone with `materials.manage`) and shows its photo; its name follows the material ("Iconic double switch, White"), kept in step through `materials.changed`. Labour is unchanged. The price list's brand chips filter by the material's brand; brands are edited in Materials. Quotes now depends on Materials.
- **The migration** (`20261124090000_materials`) copied `PriceBrand` into `MaterialBrand` (same ids), made a material for every material item (same id as the item, its name and brand, in the business's trade; removed items became removed materials), linked them, then dropped `PriceItem.brandId` and `PriceBrand`.

### What part 2 built (Nov 2026)

- **The `handover` Block** (`blocks/handover`, optional; depends on jobs, materials, clients, templates and signatures). Permissions `handover.view`, `handover.edit`, `handover.share` as above, plus **`handover.settings`** (Settings › Handover; Owners only by default).
- **On the job page**, a Handover card ("12 lines", or "Start the list") on the whole job, not on each level. It opens **`/handover/<job>`**:
  - grouped by trade (a heading only when there's more than one), then room, General first; each room has **Add**;
  - **Add a material** picks from Materials (or "Add a new material…"), then asks for the room (typed, with the job's rooms suggested), quantity (blank prints TBC) and a note;
  - tapping a line opens the same sheet, with the **Finish** choices from its family (swap White for Black) and **Remove**;
  - **Rooms**: the print order (up and down) and **Rename**, which moves every line in it (blank moves them to General). Rooms typed differently ("kitchen", "Kitchen ") are the same room;
  - **Sheet settings**: Show quantities, Each room on its own page, Cover page, this job's title, and the cover picture (uploaded; picking one of the job's photos comes later);
  - **PDF** opens `/handover/<job>/pdf` (page pictures inside Grid, with Download).
- **The PDF** (`pdf.ts`, `document.tsx`, `columns.ts`, `schedule.ts`): landscape A4 (`renderPdf(..., { landscape: true })` in templates), as §3. Each trade is one table whose JOB / SECTION rows and column headings repeat on every page; a room's divider always stays with its first line. With **Each room on its own page**, each room is its own table and its name repeats with the headings when it runs over. With rooms following on, a room that runs over doesn't repeat its name ("KITCHEN (continued)" isn't printed yet). The footer on every page (the cover too) is the business name and phone, and page x of y. **Date prepared** is the day that PDF was made. Pictures go in as the small copies (about 480 px, plenty for the 40 mm box) and the cover as the display copy.
- **Kept until the list changes:** `<files>/.cache/handover/<job>/<fingerprint>/` holds the PDF and its page pictures. The fingerprint covers everything that prints (lines, materials, switches, settings, branding), so any change makes a new one and the old one is removed. Archiving a job drops it (made again when asked for). It shows in the job's Storage section as Handover.
- **Settings › Handover** (`/handover/settings`): the cover title, and per trade its printed name and whether **Link** and **Notes** print.
- **The client's link:** one at a time per job, made from the Handover page (No end, 30 days, 90 days or 1 year), with Copy, **Email to client** (to the job's client's email, changeable; makes a link first if there isn't one; the PDF is attached) and **Turn off**. It shows how often and when it was last opened. `/h/<token>` shows the business (logo, phone, email, website), the title, job and address, when the list last changed, **Download PDF**, and the list by trade and room with photos (tap for a bigger one), finishes, quantities when shown, notes and **Product page** links. Public API at `/api/public/handover/h/<token>/` (`pdf`, `logo`, `picture/<file>`): only pictures of materials on that job's list, or its cover. `h` is a reserved address.
- **Data:** `HandoverItem`, `HandoverSettings`, `HandoverCompanySettings`, `HandoverShare` as §4 (migration `20261125090000_handover`). Activity log entries: lines added, changed and removed, sheet settings, rooms renamed, settings, links made, turned off and emailed. Clean-up: `purgeProject` (returns the cover picture), `purgeCompany`, `companyUsage`, `jobStorage`.
- **Materials** gained `materialsForCompany` (for the PDF and the link, where nobody is signed in), and `@grid/block-materials/trades` and `uploadPhoto` for screens.
- **Not yet:** bring in from plans and the accepted quote (part 3, below), a cover picture picked from the job's photos, "(continued)" on a room that runs over, and the QR code.

### What part 3 built (Nov 2026)

- **Bring in from plans / quote / plans and quote** on the job's Handover page (with `handover.edit`; shown when Markups or Quotes is on). It opens a sheet listing, each with a tick:
  - **New**: ticked. "× 8, from Downlight 1, Downlight 2".
  - **Changed**: ticked. "Plans now have 26, the list has 24. Update?"
  - **Not there any more**: brought in before, no longer counted. **Not** ticked: taking lines off is your call.
  - **Changed by hand, left alone**: shown, never touched.
  - **Not linked to a material**: icon numbers or quote lines with no material, with how to link them (the quote's Take-off links an icon number to a price list item; the Price list links the item to a material).
  Bring in works the list out again before changing anything, so a stale sheet can't undo newer work.
- **Plans** (decided Nov 2026): placed icons (not "Just me") are added up into **one line per material per level**. When the icons are on more than one level, the room starts as the level's name ("Ground floor"; with the building's name when the job has more than one building) to rename or split; on one level it's blank, as §2 says. Two icon numbers linked to the same material become one line. `sourceRef` is `<level>:<material>`.
- **Accepted quotes**: material lines (from a material price list item, or typed as Material) of every accepted quote on the job, optional extras only when the client chose them. One line per material per quote, room blank. `sourceRef` is `<quote>:<material>`. Quote lines the plans take-off made are **left out while Markups is on**: the plans bring the same count in, split by level, so nothing is counted twice.
- **Changed by hand** now means the **quantity or material** changed (the finish swap counts). Changing the room or note, or renaming a room, doesn't: rooms and notes are always yours and Bring in never changes them. Lines say "From plans" or "From quote" (", changed by hand") under their name.
- **How Handover gets the counts without needing Markups or Quotes on:** two Block hooks in core (`packages/core/src/block.ts`), like `planDrawing`. `jobMaterials` returns `JobMaterialRow`s (Markups: icon counts per level with the number's price list item; Quotes: accepted quote lines with their material). `priceItemMaterials` (Quotes) gives the material behind a price list item. Handover asks every switched-on Block that has them (`blocks/handover/bring-in.ts`); the adding up and comparing are plain functions in `bring-in-plan.ts`, tested.
- Activity log: lines **brought in** (with "from plans" or "from quote"), counts updated and lines taken off.



## 6. Costs, categories and supplier price lists (decided Dec 2026)

- **Materials hold costs, never markups.** The Materials list is for materials and what they cost you: description, brand, category, unit, cost, the suppliers' prices and their history. How much you add on top belongs to the **quote, Kit, line or job** (and any other way a business wants to use a markup), never to the material.
- **Cost** is per one unit, ex GST, kept to 4 decimals (cable by the metre). It comes from the supplier the material is **bought from**, or is typed in by hand (which stops it following a supplier). Only people with **See material costs** (`materials.costs.view`, Owners and Admins by default, like the quote's costs) see it.
- **Categories**, two deep at most ("Cable", then "Cable › TPS"), made by hand at Materials › Categories or brought in by a price list. The Materials list filters by category (chips, then subcategory chips) and searches category names, barcodes and suppliers' codes. Removing a category removes its subcategories; the materials stay, without one.
- **Suppliers** (Settings › Suppliers, `/materials/suppliers`): the wholesalers you buy from, with your account number, each price list imported and what it did.
- **Importing a price list** (`/materials/import`, **Import supplier price lists**, `materials.import`, Owners and Admins by default):
  - **CSV or Excel**, read on the phone or computer (the first sheet; a CSV that isn't UTF-8 is read as Windows text, as wholesalers' portals write it). The heading row is found under any title rows.
  - **Columns are mapped once per supplier.** Grid guesses from the headings (Item Code, Stock Code, Description, Trade Price, Nett, RRP, UOM, Product Group…), you check each one with an example from the file, and it's remembered by heading for that supplier's next file. Fields: supplier's code and description (needed), trade price, list price, price per (100 m of cable), unit, brand, maker's part number, category, subcategory, barcode.
  - **Trade price first, else list price.** A line with neither, or with no code, is skipped and listed. "Prices include GST" takes the tax off (costs are always ex GST). Units are written in words ("EA" → each, "LTH" → length, "MTR" → m).
  - **New lines are added** as materials (the trade you pick, the file's brand and category), bought from that supplier.
  - **Matching:** the supplier's code first (their earlier file); else the same maker's part number (and brand) or barcode, so a second wholesaler's file finds the same material and adds its price alongside.
  - **What changes:** each line's price for that supplier is kept under its code. A material's cost moves only when it's bought from that supplier (or had no cost). Names and details of materials already in Grid are never changed; a category is filled in only where there's none.
  - **Preview first:** how many are added, matched, cost up or down, the same, new brands and categories; the biggest cost changes first (so a typo stands out); the first new materials; skipped lines with why. Nothing is saved until **Import**.
  - **No brand column:** an option takes the brand from the description's first word ("CAROMA RIVIERE…"). **Off until ticked**: a first word isn't always a brand ("ABRASIVE DISC").
- **A material's page** shows **Suppliers** (each one's code, price and date, Buy from, Cheapest) and **Cost history** (typed in, price list, or Buy from changed).
- **The price list follows:** a price list material item takes its material's cost, to the cent, whenever it changes (`materials.costsChanged`); its Your cost box says "From Materials". Quotes already made keep their own prices.

### Bulk changes (decided Dec 2026)

- For brands and categories a price list didn't get right ("ZIP…" lines with no brand; "ABRASIVE" made a brand by the first-word option). On the Materials list: search and filter, **Select**, tick materials (or **Tick these 500**, or **Tick all N that match**, which reaches past the 500 the list shows), then **Change brand or category**.
- The sheet sets the **brand** and/or **category**: leave as it is, an existing one, a new one (a name already there is used, so "Zip" finds "ZIP"), or none. Nothing else changes. Needs `materials.manage`.
- **Name starts with** (a tick under the search) finds names beginning with the search ("ZIP…" but not "EZIPIT…"), so a brand that starts the description can be picked out cleanly.
- The list now shows how many match (`GET /api/materials/count`), searches with trade, brand and category on the server, and puts **No brand** next to All brands.
- `POST /api/materials/bulk` takes the ticked ids, or the list's filters for "all that match" (the same `materialWhere()` the list uses). One activity entry: "Changed in bulk", with how many and to what.
- Not yet: removing brands left with no materials in one go (brands are shared with Assets, so it needs their check), and merging two brands.

### Filter by supplier (decided Dec 2026)

- The Materials list has a row of **supplier chips** (All suppliers, then each one), for people who can **See material costs** (the same people who see Suppliers). Picking one shows only the materials on that supplier's price list (they have a price from them), whether or not they're bought from them.
- With a supplier picked, the **search stays inside their materials** and also looks at their own description from the file and any part of their code. With **All suppliers**, the search covers every material as before.
- It works with the other filters (category, trade, brand, Name starts with), the count, and bulk changes' "all that match" (`supplier` in `listQuery`, used by `materialWhere()`).
- Suppliers has a **Materials** button on each supplier with prices, opening `/materials?supplier=<id>`.

### Filters button (decided Dec 2026)

- The supplier, category (and subcategory), trade and brand chips moved off the page into a **Filters** sheet, opened by a **Filters** button across from **Select** at the top of the list. The button shows how many filters are on. It hides while selecting (the header shows how many are ticked instead).
- The sheet's chips change the list straight away; the footer has **Clear all** and **Show N materials** (closes it).
- On the page, under the search, the filters that are on show as chips with ✕ to take each one off, and **Clear all** when there's more than one. Search, Name starts with and the Categories / Suppliers / Import links stay on the page.
- `Section` in `@grid/ui` takes `leading` (a button where the title goes); `BrandChips` takes `bare` (just the chips, no Brands card).

### Still to decide (part 5)

- Decided 5 Dec 2026: see §8. Part 5 is built in steps; steps 1 (the markups), 2 (quotes and Kits pick from Materials), 3 (invoices), 4 (Labour & set prices, take-off links) and 5 (Costs have changed) are done, which finishes part 5.

### What part 4 built (Dec 2026)

- `Material` gained `categoryId`, `cost Decimal(14,4)`, `unit` (default "each"), `supplierId` (bought from), `costUpdatedAt`, `barcode`. New tables: `MaterialCategory` (`parentId`, two deep), `MaterialSupplier` (`account`, `mapping` Json, `lastImportAt`), `MaterialSupplierPrice` (unique per supplier and code; `tradePrice`, `listPrice`, `unit`, `description`), `MaterialCostHistory` (`source` MANUAL | IMPORT | SUPPLIER), `MaterialImport` (what each import did). Migration `20261204120000_materials_supplier_prices` gave each material its price list item's cost, turned suppliers typed on price list items into Suppliers and their codes into supplier prices.
- `blocks/materials/import.ts` (pure, tested with Cooks Plumbing Supplies' customer price report): `guessColumns`, `findHeadingRow`, `readPrice`, `readPricePer`, `readUnit`, `brandFromDescription`, `readRows`. `import-service.ts`: `previewImport` and `applyImport` work it out the same way from the database; saving is batched (42,000 lines in about 20 seconds). `prices.ts`: categories, suppliers, a material's prices and Buy from.
- Routes under `/api/materials`: `categories`, `suppliers`, `import/preview`, `import`, `:id/prices`, `:id/buy-from`. Permissions `materials.costs.view` and `materials.import` (no grants: Owners and Admins). Activity: material category, supplier (created, updated, deleted, imported).

## 7. Favourites (decided and built Dec 2026)

- **Star a material** to keep it at the top when you pick materials for a **quote or a job**. Every picker shows a **Favourites** group first, then **All materials** (or **All items** in the quote's price list, which has labour too). A Favourite isn't repeated below.
- **Each person's own,** within one business. A sole trader won't notice; on a team, one sparky's go-to downlight isn't forced on everyone. Anyone who can see Materials can star (it's their own list), so no new permission.
- **Where:** the quote's **Add from price list**, a job's materials (Handover list, through `MaterialPicker`), the price list's **Pick a material**, and a Kit's material lines. Searching keeps the groups: matching Favourites stay on top. The Materials list has **Show: My favourites** at the top of its **Filters** sheet instead of a group, shown as a chip to take off like the other filters, so the Filters button is always there.
- **Starring:** a ☆ button on each row (tapping it never picks the material), in the header of a material's page, and in the price list form for a material item. It saves straight away and goes back if saving fails. While you're picking, an un-starred row stays put until the list loads again, so nothing jumps under your finger.
- **The price list follows the Material's star.** A material item is a Favourite when its material is one of yours. The price list's own **Star it** tick is now only for labour (and anything else that isn't a material), and stays shared by the business. Saving a material item always clears its old tick.
- **Not written to Settings › Activity:** starring is a personal setting, like favourite icons, and would flood the business's log. (The one exception to the audit rule in `CLAUDE.md`.)
- **Removed materials** drop out of Favourites and come back with Put back; removed for good, the Favourite goes too. Someone who leaves keeps their Favourites in the database, seen only by them if they come back. Bulk changes and price list imports never touch Favourites.

### What it built (Dec 2026)

- `MaterialFavourite` (`companyId`, `userId`, `materialId`, `createdAt`; unique per person and material; cascades with the material). Migration `20261205072602_material_favourites` made one for **every active member** of the business for each price list material item that was starred, so nobody lost their pinned list, then cleared those ticks. Labour stars were left alone.
- `GET /api/materials?favourites=first` (pickers: Favourites first, up to 200, never cut off by the list's 500) and `?favourites=only` (Filters › Show › My favourites; also works for **Tick all that match**). Every row has `favourite`. `PUT` and `DELETE /api/materials/:id/favourite` star and un-star (safe to repeat; another business's material is a 404).
- `GET /api/quotes/items` now returns the person's Favourites first, the same way, with `favourite` worked out by `isFavouriteItem()` (`blocks/materials/favourites.ts`, tested).
- UI: `FavouriteStar`, `PickerGroupHeading`, `splitFavourites` and `useStarred` in `@grid/block-materials/components`. Kits now depends on Materials for them.

## 8. Markups: business, category, client, job and the order (decided Dec 2026, part 5)

Part 5 takes markups off the price list: quotes and invoices will pick materials straight from Materials, and a material line's price is **its cost plus a markup**. The full plan (decided 5 Dec 2026) is `blocks/materials-part5-markups-plan.md` in the Grid Project. In steps:

1. **Markup settings and the order** (built, below).
2. Quotes and Kits pick from Materials; lines priced from cost + markup (built, below).
3. Invoices the same (built, below).
4. Take-off icon numbers link to Materials; the price list's material items go; the price list is renamed **Labour & set prices** (built, below).
5. Draft quotes offer **"Costs have changed"** / **"Markups have changed"** with a Review (tick lines, Update, or Keep as is). Sent quotes never change (built, below).

### Which markup prices a line

The first place in the business's **order** that has a %. Grid's order, most specific first:

1. **Line**: typed on the line (always first, can't be moved: a % typed on one line always wins).
2. **Kit**: the Kit's markup for its materials.
3. **Quote**: the quote's materials markup (the switch on the quote: "markup on the total").
4. **Job**: this business's markup for the job, for every quote, variation and invoice on it.
5. **Client**: a client's standing markup, for every job they give you. A person's own, else their client business's.
6. **Category**: the business's % for the material's category; a subcategory with none uses its parent's.
7. **Business**: the one business %.

- **Business is the fallback wherever it sits**: if nothing above it has a %, it's used; anything below it only counts when no business % is set.
- A **0%** markup counts as set (selling at cost is a choice). Empty means "not set here".
- Each material line shows where its markup came from: "Custom markup 30%", "Kit markup 40%", "Job 15%", "Client: Hammond Builders 18%", "Cable 15%", "Business 25%" (the quote's own reads as before, with no badge). Only for people with `quotes.costs.view`.
- Example: with **Category** dragged above **Client**, a Cable line for Hammond Builders (18%) gets "Cable 10%", while their fittings (no category %) still get "Client: Hammond Builders 18%".

### Where they're set

- **Settings › Materials › Markups** (`/materials/markups`, **Set materials markups**, `materials.markups.manage`, Owners and Admins): the business %, the **Order** (drag by the handle, or ▲ ▼; Line locked first; **Reset to Grid's order**; a live example under the list), and a % per category (a subcategory shows "Uses Cable (15%)" until given its own). One activity entry per save saying what changed.
- **A client's page** and **a client business's page**: a **Materials markup** card (people with `quotes.costs.view`), saying what's used without it ("Uses Hammond Builders's 18%", "Uses your business markup, 25%").
- **Job settings**: the same card, for this business's part of the job (`ProjectCompany`, so each business on a shared job has its own).
- Never on a material.

### Kept on the quote

A quote keeps the job's, client's, category and business markups and the order it was priced with (`Quote.markupContext`). They're worked out when the quote is made, and again only when its **client or job changes** (a different client's markup belongs to them). Changing a setting never changes a draft by itself (step 5 offers it) and never changes a sent quote. Quotes made before this have none, so they price as they did. Each material line keeps its material's category when it's added (`QuoteLine.categoryId`).

### What step 1 built (Dec 2026)

- `blocks/materials/markups.ts`: the plain rules (`chooseMarkup`, `cleanMarkupOrder`, `categoryMarkup`, `markupLabel`, `MarkupContext`), tested, shared by the server and the quote screen. `money.ts` `markupChoiceFor()` walks the order; `calculate()` takes `markupContext` and says which markup priced each line.
- Data (migration `20261205120526_markup_settings`): `MaterialMarkupSettings` (`businessPct`, `markupOrder`, empty for Grid's order), `MaterialCategory.markupPct`, `Client.materialMarkupPct`, `ClientBusiness.materialMarkupPct`, `ProjectCompany.materialMarkupPct`, `Quote.markupContext`, `QuoteLine.categoryId` (filled in for material lines already on quotes).
- API: `GET`/`PUT /api/materials/markups`; `PUT /api/quotes/markups/client/:id`, `/client-business/:id`, `GET`/`PUT /api/quotes/markups/job/:id`.
- The `job.settings` panel slot on Job settings (`JobSettingsPanelProps`), and `ClientPagePanelProps.kind` (a person's page or a client business's).

### What step 2 built (Dec 2026): quotes and Kits pick from Materials

- **Quotes:** Add a line › **Materials** ("From your Materials, at cost plus your markup") opens the Materials picker: Favourites on top, search, the ☆ on each row, Add a new material (with `materials.manage`). It stays open and counts what's added ("Added ×2"); tapping the same material again adds one more to its line. The line takes the material's name, unit, cost and category (`QuoteLine.materialId`, `categoryId`), and is priced from its cost by the markup order. A material line with a cost but no markup anywhere shows **At cost: no markup set**; one with no cost shows "No cost, so not marked up" as before. The price list choice now reads "Labour and set prices you've saved".
- **Saving checks the material** is this business's (else "That material isn't in your Materials any more"). A line already on the quote keeps working if its material is removed later. For people who can't see costs, a new material line takes its cost from the material, so the markup still prices it.
- **Kits:** a material line picks from Materials (`KitLine.materialId`), with **Pick a material** / **Change**. Settings › Kits prices it at its cost plus the line's or Kit's markup, else the business's category or business markup (in its order), else cost, from `GET /api/kits/materials?ids=` (`materialPricesByIds`). Added to a quote, the line keeps its material, and when the line and Kit have no markup the quote's job, client, category and business markups price it. **From a quote** brings material lines across linked to their Material.
- **Handover** "Bring in from the accepted quote" reads the material straight off the quote line.
- **Still on the price list until step 4:** its material items keep working on quotes, Kits and the take-off.

### What step 3 built (Dec 2026): invoices pick from Materials

- **Lines › Materials** on a draft invoice opens the Materials picker (stays open, "Added ×2"; the same material again adds one more). The server prices each one for the invoice's job and client: the material's cost plus the first of the **job's, client's, category or business** markup in the business's order (an invoice has no line, Kit or quote markup of its own), with tax added when the invoice's prices include it (`POST /api/invoices/:id/material-lines`, `priceMaterialsFor`).
- Each line keeps its material, cost and the markup that priced it (`InvoiceLine.materialId`, `cost`, `markupPct`, `markupFrom`, `markupLabel`), worked out and kept on the server: they never come from the browser. Changing a markup later never changes a line already on an invoice; a new line gets the new one.
- The line shows where its price came from to people who see costs: "Job 15%", **At cost: no markup set**, **No cost: type a price**, or **Price typed in** when the unit price was typed over the worked-out one. Never on the PDF.
- A material that isn't this business's, or was removed, can't be added ("that material isn't in your Materials any more").
- An invoice made from accepted quotes still takes their agreed lines as they were (one line per Kit shown as one line), without linking them to Materials.
- Invoices now depends on Materials (for the picker).

### What step 4 built (Dec 2026): Labour & set prices, take-off links to Materials

- **The price list is now Labour & set prices** (Settings › Labour & set prices; the address `/quotes/price-list` stays so old links work). Two kinds: **Labour** (rates) and **Set price** (`PriceItemKind.SET`: "Supply and install a double GPO $165", a call-out fee, test & tag per item), quoted at their price and never marked up. A set price goes on a quote as an Other line (no kind). Starred items come first when quoting, shared by the business. Materials can't be added here any more ("For a material on its own, use Materials").
- **Migration** `20261205210000_price_list_materials_moved`: quote lines, Kit lines and take-off icon numbers that pointed at a price list *material* item now point at the Material itself (`materialId`); a material item with no Material became a Set price; the material items were removed; `PriceItem.materialId` was dropped. `PriceItemKind.MATERIAL` stays in the database's list but isn't used.
- **Take-off:** an icon number links to a **Material** (`JobIconVersion.materialId`) or a Labour & set prices item, never both. **Pick a material** opens the Materials picker ("What this icon number is priced as on the quote"), with **A labour rate or set price instead** (and back again: **Pick a material instead**). A material from the take-off goes on the quote like one added from Materials, priced from its cost by the markup order. Handover's Bring in from plans now reads the material straight off the icon number.
- `GET /api/materials?ids=` looks materials up by id (the take-off's names and lines).
- Gone with the price list's materials: the "materials.changed" and "materials.costsChanged" handlers that kept material items' names and costs in step, Quotes' `priceItemMaterials` hook, `isFavouriteItem`, and brand filtering of the price list. Supplier price lists (a wholesaler's file in Settings › Suppliers) keep that name: they're a different thing.

### What step 5 built (Dec 2026): "Costs have changed" / "Markups have changed"

- A **draft** quote checks, when it's opened (and when you come back to the tab), whether any material line's cost is different from its material's cost now (a supplier's price list, Buy from, typed in Materials), and whether the job's, client's, category or business markups or their order are different from the ones the quote kept, in a way that would change a price. If so, a note sits over the prices: **"Costs have changed on 2 lines · Markups have changed"** with **Review**.
- **Review** lists each line: cost old → new (up or down) and its price old → new, ticked; and **Use the markups as they are now** with the lines it would re-price ("Job 15% → Job 20%"). **Update** takes the ticked costs and (if ticked) the markups as they are now; **Keep as is** hides the note until something changes again (`Quote.changesKept` keeps what was there).
- Only drafts (a revision of a sent quote is a draft too), only for people with `quotes.costs.view`; Update also needs `quotes.create`. Lines in a fixed-price Kit aren't offered (their price is the Kit's). Written to Activity: "prices updated" (how many lines' costs, and markups) and "prices kept".
- Invoices don't need it: a material line is priced when it's added and kept (step 3).
- `GET /api/quotes/:id/changes`, `POST /api/quotes/:id/changes` (`{ lines, markups }`, lines by their place on the quote), `POST /api/quotes/:id/changes/keep`. `blocks/quotes/changes.ts`.

