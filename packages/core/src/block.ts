// The contract every block fills in. A block is a folder with a
// block.ts that default-exports defineBlock({...}).

import type { LineStandard, StandardsUsedOnHook } from "./standards.ts";
import type { HomeWidgetDef } from "./home-widgets.ts";
import type { ListFilterGroup } from "./list-filters.ts";

/** Permission keys are "<block>.<thing>[.<action>]", e.g. "rfis.create". */
export type Permission = string;

/** Built-in roles every company gets. Companies can add custom roles too. */
/**
 * The built-in roles, highest first. ADMIN gets every permission; OWNER every
 * one but those marked `adminOnly` (putting things back from Recently
 * deleted, docs/recently-deleted.md "Admins"). The person who sets up a
 * business is its Admin; a business always keeps at least one.
 */
export const SYSTEM_ROLES = ["ADMIN", "OWNER", "FOREMAN", "EMPLOYEE", "VIEWER"] as const;
export type SystemRole = (typeof SYSTEM_ROLES)[number];

/** Places in the UI a block can add menu items to. */
export const MENU_SLOTS = [
  "sidebar.main",
  "header.actions",
  /** Links in the Shortcuts widget on Home (docs/home-widgets.md). */
  "home.shortcuts",
  "project.tabs",
  "plan.toolbar",
  "settings.company",
  "settings.user",
  /** The Actions menu on the centre button, once checked in to a site (docs/navigation.md §5a). */
  "shell.quick",
] as const;
export type MenuSlot = (typeof MENU_SLOTS)[number];

export interface PermissionDef {
  key: Permission;
  label: string;
  description?: string;
  /** Only the Admin role gets it by default, not Owners (a custom role can still be given it). */
  adminOnly?: boolean;
}

export interface MenuItem {
  /** Unique across all blocks, e.g. "companies.members". */
  id: string;
  slot: MenuSlot;
  label: string;
  /** Icon name from the app's icon set (e.g. lucide). */
  icon?: string;
  href: string;
  /** Hidden unless the user has this permission. */
  permission?: Permission;
  /** Lower sorts first. Default 100. */
  order?: number;
  /**
   * sidebar.main only: where the item shows (docs/navigation.md §5).
   *  - "primary": phone bottom bar, tablet rail and desktop sidebar (e.g. Sites, My work). The phone bar fits two.
   *  - "main":    desktop sidebar top list (e.g. Quotes); under More on phone and tablet.
   *  - omitted:   under More everywhere (e.g. Assets, Documents, Inductions).
   */
  prominence?: "primary" | "main";
  /**
   * Team features (docs/roadmap.md, Phase 1). teamOnly items hide while the
   * company is solo (one active member, no pending invites); soloOnly items
   * show only then (e.g. "Add a team member").
   */
  teamOnly?: boolean;
  soloOnly?: boolean;
  /** Label to use while the company is solo, e.g. "Business details". */
  soloLabel?: string;
  /**
   * Other path prefixes that should highlight this item, e.g. Sites stays
   * highlighted inside a job: activeFor: ["/jobs"].
   */
  activeFor?: string[];
  /**
   * settings.company only: the heading it sits under on the Settings page
   * (Dec 2026), one of SETTINGS_GROUPS. Left out, it goes under "Other".
   */
  group?: SettingsGroup;
  /**
   * Settings pages only: other words people might search the Settings page
   * for, e.g. ["GST", "ABN"] for Tax & currency.
   */
  keywords?: string[];
}

/** The headings a business's settings sit under on the Settings page, in this order (Dec 2026). */
export const SETTINGS_GROUPS = ["Company", "Emails", "Clients & quotes", "Finance", "Jobs", "Materials & assets"] as const;
export type SettingsGroup = (typeof SETTINGS_GROUPS)[number];

/** Who is making a request, resolved once per request by the app. */
export interface RequestContext {
  userId: string;
  /** The company the user is acting as (company switcher). */
  companyId: string | null;
  permissions: ReadonlySet<Permission>;
  /** Blocks effectively enabled for companyId (see registry.effectiveEnabled). */
  enabledBlocks: ReadonlySet<string>;
  /**
   * The active company has one active member and no pending invites.
   * Worked out per request, never stored. While solo, blocks skip
   * assign-to-person, approvals and review steps (the Owner can do it all).
   * False when there's no active company.
   */
  solo: boolean;
  /**
   * Set when the request came in on a business's own web address (e.g.
   * app.sparkyco.com.au, docs/business-email.md "Web addresses"): that
   * business is the only one that can be used there. Null or left out on
   * the server's own address, where people switch freely.
   */
  addressCompanyId?: string | null;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RouteRequest {
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
}

export type RouteHandler = (ctx: RequestContext, request: RouteRequest) => Promise<unknown>;

export interface RouteDef {
  /** Required permission. Omit for "any signed-in user". */
  permission?: Permission;
  /** Reject when no active company is selected. Default true. */
  requireCompany?: boolean;
  handler: RouteHandler;
}

/** Keys look like "GET /", "POST /:id/invites". Paths are relative to /api/<blockId>. */
export type Routes = Record<string, RouteDef>;

/**
 * A request from someone who isn't signed in: a customer opening a quote
 * link, anyone checking a signed PDF. The block itself decides what the
 * link or code in the path allows; nothing else is trusted.
 */
export interface PublicRequest {
  params: Record<string, string>;
  query: URLSearchParams;
  /** Parsed JSON, or null. */
  body: unknown;
  /** The raw bytes when the body isn't JSON (an uploaded file), else null. */
  bytes: Uint8Array | null;
  /**
   * The exact bytes sent, JSON or not (null for GET), for checking a
   * webhook's signature, which is worked out over these bytes.
   */
  raw: Uint8Array | null;
  /** A request header, e.g. a webhook's signature ("x-xero-signature"). */
  header: (name: string) => string | undefined;
  /** Best guess at the caller's address (X-Forwarded-For when behind a proxy). */
  ip: string;
  userAgent: string;
  /** A cookie sent with the request (e.g. a Wallet link unlocked with its PIN). */
  cookie: (name: string) => string | undefined;
}

export interface PublicRouteDef {
  handler: (request: PublicRequest) => Promise<unknown>;
  /** Largest body accepted, in bytes. Default 64 KB. */
  maxBytes?: number;
}

/** Mounted at /api/public/<blockId>. Same key style as Routes. */
export type PublicRoutes = Record<string, PublicRouteDef>;

export interface EventMeta {
  emittedBy: string;
  companyId: string | null;
  actorId: string | null;
}

// Handlers receive payloads typed by the emitting block's exported types.
export type EventHandler<P = any> = (payload: P, meta: EventMeta) => void | Promise<void>;

export interface BlockDefinition {
  /** Lowercase, e.g. "companies". Also the API prefix: /api/companies. */
  id: string;
  /**
   * The first word of this block's page addresses, when it isn't the id:
   * the projects block's pages are at /jobs/... because the screens say
   * "job". Default: the id (/sites, /plans/sheet/<id>). Can't be one of
   * RESERVED_ADDRESSES (the app's own pages).
   */
  address?: string;
  name: string;
  version: string;
  description?: string;
  /** Core blocks can't be switched off by a company. */
  required?: boolean;
  /** Block ids this one needs. Disabled automatically if any is off. */
  dependsOn?: string[];
  permissions?: PermissionDef[];
  /** Which built-in roles get which of this block's permissions. ADMIN always gets all, OWNER all but `adminOnly` ones. */
  grants?: Partial<Record<Exclude<SystemRole, "ADMIN" | "OWNER">, Permission[]>>;
  menus?: MenuItem[];
  /** Lazy so a block's server code only loads when called. */
  routes?: () => Promise<Routes>;
  /** Routes for people who aren't signed in, at /api/public/<blockId>. Lazy. */
  publicRoutes?: () => Promise<PublicRoutes>;
  /** Events this block emits (documentation + validation). */
  emits?: string[];
  /** Events this block reacts to, from any block. */
  on?: Record<string, EventHandler>;
  /** Tables phones sync offline (used from stage 5). */
  syncTables?: string[];
  /** Notification types this block can send (used from stage 6). */
  notifications?: string[];
  /**
   * Where a quick-route code (QR / short link, docs/navigation.md §7) for
   * one of this block's things should open. Keyed by RouteCode.entityType,
   * e.g. { Project: (id) => `/jobs/${id}` }.
   */
  routeTargets?: Record<string, (entityId: string) => string>;
  /**
   * Where a quick-route code opens for someone who isn't signed in, when
   * the thing has a public page (a worker's tool tag: "This belongs to…").
   * Without one, /go/<code> asks them to sign in. Keyed like routeTargets;
   * gets the code too, since public pages are found by it.
   */
  publicRouteTargets?: Record<string, (entityId: string, code: string) => string>;
  /**
   * Who may download a file this block attached (StoredFile.blockId).
   * Lazy, so the manifest stays free of server code. /api/files/<id> asks it.
   */
  fileAccess?: () => Promise<(ctx: RequestContext, fileId: string) => Promise<boolean>>;
  /**
   * The nightly storage clean-up asks each block to purge what people
   * deleted before `before` (Recently deleted has run out). Lazy, so the
   * manifest stays free of server code. See docs/photos-block.md.
   */
  cleanup?: () => Promise<BlockCleanup>;
  /**
   * What this block has filed to a building or level (photos, notes, plan
   * sheets, quotes, report items, gear, jobs that cover it), from any
   * business, Recently deleted included (docs/stage-2-projects.md "Archiving
   * and deleting buildings and levels"). Only one never used is deleted.
   * With `activeJobsOnly`, only jobs still on that cover it count (Archive);
   * other blocks answer nothing then. Lazy.
   */
  placeUsage?: () => Promise<(query: PlaceUsageQuery) => Promise<LevelUsage[]>>;
  /**
   * Moving a job's things from one floor to another (Job settings › Move to
   * another floor, docs/stage-2-projects.md "Moving a job to another
   * floor"): the places this block has things on a job, what's at one, and
   * moving them. Every business's things on the job move, not just the
   * host's. Asked even when the business has the block off: its rows are
   * still there. Lazy.
   */
  jobAreaMove?: () => Promise<JobAreaMoveHook>;
  /**
   * What this block has that belongs to, or points at, something an Owner
   * wants to delete (docs/recently-deleted.md "Only when nothing uses it"):
   * a job's photos, plans, quotes, visits and ticked checklist items; a
   * client's jobs, quotes and invoices; a site's jobs and quotes; a quote's
   * invoices. Delete is refused while anything live is listed
   * (`includeDeleted: false`). The nightly clean-up asks again with
   * `includeDeleted: true` and leaves a thing in Recently deleted until
   * nothing at all points at it, so a child is never left pointing at
   * nothing. Asked even when the business has the block off: its rows are
   * still there. Lazy. Ask every Block at once with `whatUses()`.
   */
  inUse?: () => Promise<(input: InUseQuery) => Promise<LevelUsage[]>>;
  /**
   * What this block has in Recently deleted for the person's business, for
   * Settings › Recently deleted (docs/recently-deleted.md). Each block checks
   * its own delete permission and returns nothing without it. Put back goes
   * to the item's `restorePath` (POST, the block's own route). Asked only
   * when the business has the block on. Lazy.
   */
  recentlyDeleted?: () => Promise<(ctx: RequestContext) => Promise<DeletedItem[]>>;
  /**
   * What this block keeps on disk for jobs (photos, plan sheets, documents),
   * for the job's Storage section and the Jobs table. Asked even when the
   * business has the block off: its files are still there. Lazy.
   * See docs/stage-2-projects.md "Job storage".
   */
  jobStorage?: () => Promise<(companyId: string, projectIds: string[]) => Promise<JobStorageLine[]>>;
  /**
   * Draws this block's part of a plan sheet for a shared plan link or a
   * plan PDF (markups and icons): SVG elements in sheet units (x 0 → 1
   * across, y 0 → height/width down), only what's on the chosen layers,
   * never anything marked "Just me". Asked only when the business has the
   * block on. Lazy. docs/plans-block.md "Sharing plans".
   */
  planDrawing?: () => Promise<(input: PlanDrawingInput) => Promise<string>>;
  /**
   * What this block says a job has of each material or price list item:
   * icons counted on its plans (markups), what an accepted quote agreed
   * (quotes). The handover list's Bring in adds these up. Asked only when
   * the business has the block on. Lazy. docs/materials-block.md §2.
   */
  jobMaterials?: () => Promise<(input: { companyId: string; projectId: string }) => Promise<JobMaterialRow[]>>;
  /**
   * The material behind each price list item (quotes), for rows that only
   * know the item (plan icons are linked to price list items). Lazy.
   */
  priceItemMaterials?: () => Promise<(companyId: string, priceItemIds: string[]) => Promise<Record<string, string>>>;
  /**
   * What this block has on a job that can go with an invoice (photos, job
   * documents, a signed quote): `list` what the person may see, `file` the
   * one to send as it is now. Invoices copies it when the invoice is
   * approved. Asked only when the business has the block on. Lazy.
   * docs/invoices-block.md §3d.
   */
  jobAttachables?: () => Promise<JobAttachablesHook>;
  /**
   * The one scanner (docs/navigation.md §7a) read something that isn't one
   * of Grid's own links: the page it opens (an asset whose barcode it is),
   * or null when it isn't this block's. Asked only when the business has
   * the block on. Lazy.
   */
  scanLookup?: () => Promise<(ctx: RequestContext, text: string) => Promise<string | null>>;
  /**
   * A second status for active jobs, shown after "Active": "Scheduled",
   * "To be booked" (scheduling, from its visits). Keyed by job id; a job
   * left out has none. Jobs' own status never changes. Asked only when the
   * business has the block on. Lazy. docs/scheduling-block.md "Second status".
   */
  jobSecondStatus?: () => Promise<(ctx: RequestContext, projectIds: string[]) => Promise<Record<string, JobSecondStatus>>>;
  /**
   * Filter groups this block adds to the Jobs table's Filters dialog, for
   * these jobs: Money (invoices), Quote (quotes), Assigned to (scheduling,
   * teams only), Loose ends (reports and checklists share the key). Only what
   * the person may see. Asked only when the business has the block on. Lazy.
   * docs/stage-2-projects.md "The Jobs table".
   */
  jobFilters?: () => Promise<(ctx: RequestContext, projectIds: string[]) => Promise<ListFilterGroup[]>>;
  /**
   * Filter groups this block adds to the Sites list's Filters dialog, for
   * these sites: Client and Last job (projects, which knows the jobs). Asked
   * only when the business has the block on. Lazy. docs/navigation.md §4.
   */
  siteFilters?: () => Promise<(ctx: RequestContext, siteIds: string[]) => Promise<ListFilterGroup[]>>;
  /**
   * What's still open on a job when someone finishes it: unticked checklist
   * items (checklists), visits still booked (scheduling). Finish job lists
   * them, then the Block tidies them up the way the person picked. Asked only
   * when the business has the block on. Lazy. docs/stage-2-projects.md
   * "Finishing with things left".
   */
  jobLeftovers?: () => Promise<JobLeftoversHook>;
  /**
   * Where the person is right now, for Home's "On site now"
   * (docs/stage-2-projects.md "On site now"): Scheduling says which of their
   * visits is on now and what's next today; a check-in Block (Phase 7) says
   * where they're checked in, which wins over the schedule. Asked only when
   * the business has the block on. Lazy.
   */
  whereNow?: () => Promise<(ctx: RequestContext) => Promise<WhereNow>>;
  /**
   * How Kits show on quotes and the margin to warn under (kits, Settings ›
   * Kits). Quotes asks for it when drawing a quote, so it works without
   * importing the kits Block. Asked only when the business has the block
   * on. Lazy. docs/kits-block.md.
   */
  kitSettings?: () => Promise<(companyId: string) => Promise<KitSettingsInfo>>;
  /**
   * Search a Standards library for clauses to put on a report (a future
   * Standards library Block; docs/reports-block.md "Room for a Standards
   * library Block"). Reports shows its Search Standards box only when a
   * Block the business has on answers this. Lazy.
   */
  standardsLookup?: () => Promise<StandardsLookupHook>;
  /**
   * Results this Block adds to Jump to search (docs/navigation.md §6),
   * shown under its own heading after jobs and sites. Only asked once
   * something's typed, and only for Blocks the business has on. Lazy.
   */
  jumpSearch?: () => Promise<JumpSearchHook>;
  /**
   * Where clauses from a Standards library are used on this Block's things
   * (reports, quote lines, Checklist items…), for the clause's "Used on"
   * card (docs/standards-block.md "Used on"). Lazy.
   */
  standardsUsedOn?: () => Promise<StandardsUsedOnHook>;
  /**
   * Room names this block knows for a job ("Kitchen", "Switchboard"), for
   * suggestions when another Block asks for a room (a Reports item's
   * Location). Asked only when the business has the block on. Lazy.
   */
  jobRooms?: () => Promise<(companyId: string, projectId: string) => Promise<string[]>>;
  /**
   * Make a quote on a job from plain lines (the quotes Block), so another
   * Block can start one without depending on Quotes: a Reports item becomes
   * a line for the costs to be filled in. Lazy. docs/reports-block.md
   * "Quote from a report".
   */
  quoteFromLines?: () => Promise<(ctx: RequestContext, input: QuoteFromLinesInput) => Promise<QuoteFromLinesResult>>;
  /**
   * Background work this block does, keyed by queue name, which must start
   * with the block id ("plans.render"). Lazy. Queue with app().jobs.send().
   */
  jobs?: () => Promise<Record<string, BlockJob>>;
  /**
   * Kinds of document this block makes that businesses can design their own
   * templates for (docs/templates-block.md "Extension point: document types"):
   * the quote PDF, a photo report… Ids start with the block id ("quotes.quote").
   */
  documentTypes?: DocumentTypeDef[];
  /**
   * Widgets this Block offers on Home (docs/home-widgets.md). Ids start with
   * the block id ("quotes.earnings"). The drawing is the Block's ui export
   * `homeWidgets`, keyed by the same ids.
   */
  homeWidgets?: HomeWidgetDef[];
}

/**
 * A kind of document with editable templates. Only the id, name and who may
 * use it live here; `load()` gives the templates block the rest (its
 * placeholders, elements, starters, data and template settings), typed in
 * `@grid/block-templates/types`.
 */
export interface DocumentTypeDef {
  /** "<block>.<name>": "quotes.quote". */
  id: string;
  /** "Quote". */
  name: string;
  /** Needed to preview it with a real record. */
  permission?: Permission;
  /**
   * "document" (a PDF, the default) or "email": an email a business sends a
   * client, designed in Settings › Email templates with the same editor
   * (docs/templates-block.md "Email templates"). Email ids end in "Email":
   * "quotes.sentEmail". "signature": a signature design (only the templates
   * Block's own `templates.signature`, Settings › Emails › Signatures).
   */
  kind?: "document" | "email" | "signature";
  /** Lazy: the document type's parts. */
  load: () => Promise<unknown>;
}

/** What another Block asks the quotes Block to make (quoteFromLines hook). */
export interface QuoteFromLinesInput {
  projectId: string;
  /** The quote's title when a new one is started. */
  title: string;
  /** Lines with no price yet: qty 1, each, $0, for the costs to be filled in. */
  /** standards: clauses from a Standards library to show under the line ("As per …"). */
  lines: { description: string; optional: boolean; standards?: LineStandard[] }[];
  /** Written in the quote's history and the activity log: "From report R-1001". */
  from: string;
}

export interface QuoteFromLinesResult {
  quoteId: string;
  number: string;
  /** The job the quote is on: always the job asked for. */
  projectId: string;
  /** "new": a new main quote on the job; "added": added to the job's draft quote; "variation": the job's quote had gone to the client or been accepted, so a Variation of it. */
  how: "new" | "added" | "variation";
}

/** One thing a Block found for Jump to search. */
export interface JumpResult {
  id: string;
  /** An icon name from @grid/ui's icon set ("book", "note", "file"…). */
  icon: string;
  title: string;
  /** One line under the title: where it's from, a bit of its words. */
  meta: string;
  href: string;
}

/** A Block's part of Jump to search (jumpSearch hook). */
export interface JumpSearchHook {
  /** The heading its results go under: "Standards". */
  title: string;
  /** The best few for what's typed, best first. Keep it to a handful. */
  search: (ctx: RequestContext, text: string) => Promise<JumpResult[]>;
}

/** One clause found in a Standards library (standardsLookup hook). */
export interface StandardClause {
  /** The library Block's own id for the clause, kept on the report as sourceReference. */
  reference: string;
  /** The book: "Wiring Rules", "AS/NZS 3000", "2018". */
  bookTitle: string;
  code: string;
  version: string;
  /** "3.7.2" and its heading. */
  clause: string;
  clauseHeading: string | null;
  /** A short piece of the clause's words, or null when the licence doesn't allow copying it. */
  extract: string | null;
  /** The edition the job is built to (searching from a job), so it's offered first. */
  jobEdition?: boolean;
  /** Superseded by a newer edition: still offered, after the current ones. */
  superseded?: boolean;
}

/** A Standards library a report can search (docs/reports-block.md). */
export interface StandardsLookupHook {
  /**
   * Clauses matching the words typed, best first. From a job (`projectId`),
   * the editions the job is built to come first (docs/standards-block.md).
   */
  search: (ctx: RequestContext, text: string, options?: { projectId?: string | null }) => Promise<StandardClause[]>;
  /** The in-app address that opens the clause in the library's viewer. */
  open: (reference: string) => string;
}

/** Settings › Kits, as Quotes needs them (kitSettings hook). */
export interface KitSettingsInfo {
  /** "PER_KIT": each Kit (or quote) says one line or itemised. "ALWAYS_LINE": every Kit is one line on the PDF. */
  display: "PER_KIT" | "ALWAYS_LINE";
  /** Warn when a quote's margin is under this % (null: no warning). */
  marginTargetPct: number | null;
}

/** Where someone is right now, from a block's whereNow hook. */
export interface WhereNow {
  /** On a job right now, or null. A check-in beats the schedule. */
  here: {
    source: "checkin" | "schedule";
    projectId: string;
    buildingId: string | null;
    levelId: string | null;
    /** "until 12:00 pm", or null when there's no end. */
    untilText: string | null;
    /** The visit's label ("Rough-in"), or null. */
    label: string | null;
  } | null;
  /** The next visit later today, or null. */
  next: { projectId: string; startsAt: Date; /** "1:00 pm" */ timeText: string; label: string | null } | null;
  /** How many visits the person has today (any time), for the greeting when nothing's on. */
  visitsToday: number;
}

/** One kind of thing still open on a job, for Finish job's warning (jobLeftovers hook). */
export interface JobLeftover {
  /** Stable: "checklists.items", "scheduling.visits". */
  key: string;
  /** "2 checklist items not done". */
  title: string;
  /** "Fit off GPOs · CES", or null. */
  detail: string | null;
  /** What "Mark all done and finish" does with them: ["ticks the 2 items"]; joined into one sentence with the other Blocks'. */
  doneNotes: string[];
  /** What finishing without marking them does, when it changes anything: ["cancels the visit on Fri 4 Dec"]. */
  leaveNotes: string[];
}

export interface JobLeftoversHook {
  /** What's still open on the job (empty when nothing is). */
  list: (ctx: RequestContext, projectId: string) => Promise<JobLeftover[]>;
  /**
   * Tidy up as the job finishes. "done": mark it all done (Mark all done and
   * finish). "leave": only what a finished job can't keep (future visits are
   * cancelled), the rest stays as it is.
   */
  tidy: (ctx: RequestContext, projectId: string, how: "done" | "leave") => Promise<void>;
}

/** A job's second status ("Active • Scheduled"), from a block's jobSecondStatus hook. */
export interface JobSecondStatus {
  /** Stable, for filters: "scheduled", "tentative", "toBook", "visitsDone". */
  key: string;
  /** "Scheduled". */
  label: string;
  /** "Next Thu 3 Dec", or null. */
  hint: string | null;
  tone: "default" | "warning" | "muted";
}

/** One count of a material on a job, from plans or a quote (jobMaterials). */
export interface JobMaterialRow {
  source: "PLANS" | "QUOTE";
  /** What it is, for the screen: "Double GPO 2 (Iconic)", "Q-1001: Iconic double GPO". */
  label: string;
  /** Plans: the level of the sheet it's on, or null when the sheet isn't on a level. */
  levelId: string | null;
  /** Quotes: which quote, so each accepted quote brings in its own lines. */
  groupId: string | null;
  /** Its material, when the block knows it; otherwise the price list item it's linked to. */
  materialId: string | null;
  priceItemId: string | null;
  qty: number;
  /** A quote line the plans take-off made (the plans bring it in, split by level). */
  fromPlans?: boolean;
}

/** One thing on a job that can go with an invoice (jobAttachables hook). */
export interface JobAttachable {
  /** The block's own id for it, stable while it exists: "photo:<id>", "quote:<id>". */
  itemId: string;
  /** Which list it's under in the picker: "Photos", "Job documents", "Quotes". */
  group: string;
  /** "Before: switchboard", "Q-1040 Kitchen rewire (signed)". */
  title: string;
  /** A second line: "Ground floor · 3 Dec", or null. */
  detail: string | null;
  /** "image" shows as a photo; anything else as a file. */
  kind: "image" | "pdf" | "file";
  /** A small picture for the picker, for someone signed in ("/api/files/<id>?v=thumb"), or null. */
  thumbUrl: string | null;
  /** Bytes, when known. */
  size: number | null;
  /** For sorting newest first within a group. */
  at: Date;
}

export interface JobAttachablesHook {
  /** What the job has that this person may see. */
  list: (ctx: RequestContext, projectId: string) => Promise<JobAttachable[]>;
  /** The file to send for one of them now (a StoredFile in this business), or null when it's gone. */
  file: (ctx: RequestContext, projectId: string, itemId: string) => Promise<{ fileId: string; name: string } | null>;
}

/** What to draw on a plan sheet for a share link or a plan PDF (planDrawing). */
export interface PlanDrawingInput {
  companyId: string;
  projectId: string;
  sheetId: string;
  /** The revision shown. */
  versionId: string;
  /** Every revision of the sheet (things drawn on older ones carry over). */
  versions: { id: string; revision: string; createdAt: Date }[];
  /** Sheet layers to draw (PlanLayer ids), and whether Default is one of them. */
  layerIds: string[];
  withDefault: boolean;
  /**
   * Someone signed in asked (the viewer's Download PDF): draw only what
   * they may see (the block's own view permission). Absent for a share link.
   */
  viewer?: RequestContext;
}

/** A building (levelId null: it and everything on its levels) or one of its levels (placeUsage hook). */
export interface PlaceUsageQuery {
  buildingId: string;
  levelId: string | null;
  /** Archiving: only active jobs covering it count. */
  activeJobsOnly?: boolean;
}

/** "12 photos", "1 plan sheet in Recently deleted": a count with its words. */
export interface LevelUsage {
  count: number;
  one: string;
  many: string;
}

/** A place on a job: a building, and one of its floors (levelId null = the building itself). */
export interface JobPlace {
  buildingId: string;
  levelId: string | null;
}

/** A drawing sheet at a place, ticked to move with the job or left on its floor. */
export interface JobPlaceSheet {
  id: string;
  /** "E-101 Lighting Layout". */
  name: string;
}

/** Moving a job's things from one place to another (jobAreaMove hook). */
export interface JobAreaMoveInput {
  projectId: string;
  from: JobPlace;
  to: JobPlace;
  /** The drawing sheets at `from` that move; any others stay where they are, with what's pinned to them. */
  sheetIds: string[];
  /** The job's name and the new place's ("Tower B Level 5"), for blocks that keep a place's name as written. */
  names: { job: string; to: string };
}

export interface JobAreaMoveHook {
  /** Every place this block has something on the job (deleted things too), so places outside the job's Covers can be found. */
  places(projectId: string): Promise<JobPlace[]>;
  /** What's at one place on the job right now, for the summary ("14 photos"). Recently deleted isn't counted, but moves too. */
  count(projectId: string, place: JobPlace): Promise<LevelUsage[]>;
  /** Drawing sheets at the place, each ticked to move or stay (Plans). */
  sheets?(projectId: string, place: JobPlace): Promise<JobPlaceSheet[]>;
  /** Moves this block's rows inside the projects block's transaction (a `Tx` from @grid/db). Returns what moved. */
  move(tx: unknown, input: JobAreaMoveInput): Promise<LevelUsage[]>;
}

/** The kinds of thing an Owner can delete that other things point at (inUse hook). */
export type InUseEntity = "Project" | "Quote" | "Invoice" | "Client" | "ClientBusiness" | "Site" | "Asset";

export interface InUseQuery {
  companyId: string;
  entityType: InUseEntity;
  entityId: string;
  /** Count things in Recently deleted too (the clean-up asks this before removing for good). */
  includeDeleted: boolean;
}

/** One line on Settings › Recently deleted (recentlyDeleted hook). */
export interface DeletedItem {
  /** Which list it's in: "Jobs", "Quotes", "Invoices", "Clients", "Sites", "Buildings & levels", "Assets", "Visits". */
  group: string;
  id: string;
  /** "Q-1042 Kitchen rewire". */
  title: string;
  /** "Smith Electrical · $4,200.00": a second line, or null. */
  detail: string | null;
  deletedAt: Date;
  /** Who deleted it, or null when not known (deleted before Nov 2026's change). */
  deletedBy: string | null;
  /** POSTed to put it back: "/quotes/<id>/restore" (under /api). */
  restorePath: string;
}

/**
 * One kind of thing a block keeps for one job: "38 plan sheets, 220 MB,
 * plus 2.1 GB of tiles". Lines with nothing in them can be left out.
 */
export interface JobStorageLine {
  projectId: string;
  /** Unique across blocks, e.g. "plans.sheets". */
  key: string;
  /** "Plans", for the Storage section and the Jobs table column. */
  label: string;
  count: number;
  one: string;
  many: string;
  /** What people uploaded: can't be made again. */
  originalBytes: number;
  /** What Grid made from them (thumbnails, tiles, page pictures): can be made again. */
  copyBytes: number;
  /** The part of copyBytes that archiving the job removes (plan tiles, page pictures; not small thumbnails). */
  archiveBytes: number;
  /** Still on disk in Recently deleted (originals and copies). */
  deletedBytes: number;
  /** Copies whose size isn't known yet (made before sizes were recorded). */
  unmeasured: number;
}

export interface BlockJob {
  handler: (data: Record<string, unknown>) => Promise<void>;
  /** How long one run may take before it's given up (default 15 minutes). */
  expireInSeconds?: number;
  /** Tries after a failure (default 1). */
  retryLimit?: number;
  /** Also run it on a schedule: a cron line in the server's time zone, e.g. "0 7 * * *" (7 am daily). */
  schedule?: string;
}

/** One thing a clean-up removed (or would, in a dry run). */
export interface CleanupItem {
  companyId: string | null;
  kind: "unfiled" | "deleted-photo" | "deleted-note" | "deleted-plan" | "deleted-ticket" | "deleted-tool" | "deleted-document" | "deleted-business" | "deleted-job" | "deleted-quote" | "deleted-invoice" | "deleted-client" | "deleted-site" | "deleted-building" | "deleted-level" | "deleted-asset" | "deleted-visit" | "deleted-report" | "archived-copy" | "stray";
  label: string;
  refId?: string | null;
  bytes: number;
}

export interface BlockCleanup {
  purgeDeleted?(options: { before: Date; dryRun: boolean }): Promise<CleanupItem[]>;
  /**
   * Archived jobs (phase 2e): viewing copies drawn again when someone opened
   * one, last opened before `openedBefore`, are removed again (originals and
   * thumbnails stay). docs/stage-2-projects.md "Job storage".
   */
  dropArchivedCopies?(options: { openedBefore: Date; dryRun: boolean }): Promise<CleanupItem[]>;
  /**
   * Deleting a business (docs/roadmap.md "Deleting a business"): what this
   * block holds for it, for the confirmation ("12 jobs, 240 photos").
   */
  companyUsage?(companyId: string): Promise<LevelUsage[]>;
  /**
   * The business has been deleted for longer than Recently deleted keeps
   * things: remove this block's records for it for good. Files (StoredFile)
   * are removed by the clean-up afterwards, so only rows go here. Never touch
   * what another business still uses (a shared job or site).
   */
  purgeCompany?(companyId: string): Promise<void>;
  /**
   * Deleting a job (docs/stage-2-projects.md "Deleting a job"): an archived
   * job was deleted longer ago than Recently deleted keeps things. Remove
   * this block's records for the job for good, and any cached copies on
   * disk, and return the StoredFile ids of its files: the clean-up removes
   * those afterwards. Runs dependent Blocks first (markups before plans
   * before jobs).
   */
  purgeProject?(projectId: string, companyId: string): Promise<string[]>;
}

const ID_RE = /^[a-z][a-z0-9-]*$/;

export function defineBlock<const M extends BlockDefinition>(definition: M): M {
  if (!ID_RE.test(definition.id)) {
    throw new Error(`Block id "${definition.id}" must be lowercase letters, digits or dashes`);
  }
  for (const permission of definition.permissions ?? []) {
    if (!permission.key.startsWith(`${definition.id}.`)) {
      throw new Error(`Permission "${permission.key}" in block "${definition.id}" must start with "${definition.id}."`);
    }
  }
  const declared = new Set((definition.permissions ?? []).map((permission) => permission.key));
  for (const [role, keys] of Object.entries(definition.grants ?? {})) {
    for (const key of keys ?? []) {
      if (!declared.has(key)) {
        throw new Error(`Block "${definition.id}" grants undeclared permission "${key}" to ${role}`);
      }
    }
  }
  for (const menu of definition.menus ?? []) {
    if (menu.teamOnly && menu.soloOnly) throw new Error(`Menu "${menu.id}" can't be both teamOnly and soloOnly`);
    if (!(MENU_SLOTS as readonly string[]).includes(menu.slot)) {
      throw new Error(`Menu "${menu.id}" uses unknown slot "${menu.slot}"`);
    }
  }
  return definition;
}
