// Plain-English lines for the Activity log: "Deleted a site note", "Lockbox".

/** Plain words for the things Blocks record. */
const THINGS: Record<string, string> = {
  Project: "job",
  ProjectCover: "job's areas",
  Company: "business",
  HomeLayout: "Home layout",
  HomeDefault: "business default Home",
  HomeWidgetSetting: "Home widget",
  ClientBusiness: "client business",
  Membership: "member",
  PhotoComment: "photo note",
  JobPhoto: "photo",
  JobNote: "note",
  PlanSheet: "plan sheet",
  PlanLayer: "plan layer",
  PlanShare: "plan share link",
  IconGroupColour: "icon group colour",
  LibraryDocument: "document",
  DocumentLibrary: "document library",
  DocumentSettings: "document settings",
  JobDocumentFolder: "job document folder",
  DocumentLink: "document pinned to a job",
  PlanVersion: "plan revision",
  PlanMarkup: "markup",
  PlanScale: "plan scale",
  SiteNote: "site note",
  User: "account",
  StoredFile: "file",
  PriceItem: "price list item",
  PriceBrand: "price list brand",
  MaterialBrand: "brand",
  MaterialCategory: "material category",
  MaterialMarkups: "materials markups",
  MaterialSupplier: "supplier",
  Materials: "materials",
  HandoverItem: "handover line",
  HandoverSettings: "handover sheet settings",
  HandoverCompanySettings: "handover settings",
  HandoverShare: "client handover link",
  AssetCategory: "asset category",
  LeadSource: "lead source",
  AssetSettings: "asset settings",
  Leave: "time off",
  Visit: "visit",
  SchedulingSettings: "scheduling settings",
  CompanyEmail: "business email",
  CompanyDomain: "web address",
  OwnerInvite: "Owner invite",
  SchedulingUserSettings: "scheduling settings",
  AssetFault: "asset fault",
  AssetLoss: "lost asset report",
  AssetRoutine: "asset routine",
  AssetCheck: "test or service",
  AssetBooking: "test or service",
  AssetPart: "kit piece",
  WorkerAsset: "tool (My Assets)",
  WorkerAssetPart: "tool part",
  WorkerAssetDocument: "tool document",
  WorkerAssetRoutine: "tool service routine",
  WorkerAssetCheck: "tool test or service",
  WorkerAssetPriceSource: "tool price page",
  WorkerAssetSettings: "tag settings",
  AssetDocument: "asset document",
  TaxCode: "tax code",
  SignRequest: "signing link",
  QuoteUserSettings: "quote screen setting",
  ServerSetting: "server setting",
  SheetSignoff: "row sign-off",
  JobIconVersion: "icon number",
  CustomIcon: "custom icon",
  IconDocumentLink: "manual on an icon",
  SheetSignoffSettings: "sign-off match column",
  CustomTheme: "theme",
  SentEmail: "client email",
  EmailTracking: "email tracking",
};

/** Actions that read as "<did> a <thing>". Anything else reads "<Thing>: <action words>". */
const VERBS: Record<string, string> = {
  created: "Added",
  added: "Added",
  updated: "Changed",
  updated_with_covers: "Changed",
  deleted: "Deleted",
  removed: "Removed",
  restored: "Restored",
  restored_from_deleted: "Put back",
  turned_off: "Turned off",
  turned_on: "Turned on",
  reset: "Reset",
  renamed: "Renamed",
  moved: "Moved",
  moved_area: "Moved to another floor",
  invited: "Invited",
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrew",
  completed: "Finished",
  reopened: "Reopened",
  archived: "Archived",
  signed_off: "Signed off",
  undone: "Undid",
  exported: "Downloaded",
  renumbered: "Renumbered",
  converted: "Converted",
  brought_in: "Brought in",
  retired: "Retired",
  new_tag: "Made a new tag for",
  check_out: "Checked out",
  seen: "Scanned or confirmed having",
  hidden: "Hid",
  shown: "Showed",
  return: "Returned",
  take_over: "Took over",
  move: "Moved",
  reported: "Reported",
  added_to: "Added to",
  acknowledged: "Acknowledged",
  in_repair: "Sent for repair",
  fixed: "Fixed",
  noted: "Added a note to",
  reported_lost: "Reported lost",
  reported_stolen: "Reported stolen",
  recovered: "Recovered",
  retired_as_lost: "Retired as lost",
  logged: "Logged",
  duplicated: "Duplicated",
  booked: "Booked",
  cancelled: "Cancelled",
  shared: "Shared",
  copied: "Copied",
  imported: "Imported",
  bulk_changed: "Changed in bulk",
  sent_again: "Emailed a copy of",
  reminder_sent: "Sent a reminder for",
};

const words = (value: string) => value.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
const thingName = (entityType: string) => THINGS[entityType] ?? words(entityType);
export const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function summaryOf(entityType: string, action: string): string {
  const thing = thingName(entityType);
  const verb = VERBS[action];
  if (verb) return `${verb} ${/^[aeiou]/.test(thing) ? "an" : "a"} ${thing}`;
  return `${capital(thing)}: ${words(action)}`;
}

/**
 * Who did it, when it wasn't someone signed in: a client opening an email
 * (docs/business-email.md "Email tracking") records their address as `client`.
 */
export function clientOf(diff: unknown): string | null {
  if (!diff || typeof diff !== "object" || Array.isArray(diff)) return null;
  const client = (diff as Record<string, unknown>).client;
  return typeof client === "string" && client.trim() ? client.trim().slice(0, 120) : null;
}

/** The words someone types in Activity's search, each one (lower case, no doubles). */
export function searchWords(search: string): string[] {
  return [...new Set(search.toLowerCase().split(/\s+/).map((word) => word.trim()).filter(Boolean))].slice(0, 8);
}

/**
 * The record types and actions whose plain words contain a search word, so
 * "photo" finds JobPhoto and "returned" finds "return" (the words the
 * Activity log shows, not only the names stored).
 */
export function plainWordMatches(word: string): { entityTypes: string[]; actions: string[] } {
  const needle = word.toLowerCase();
  return {
    entityTypes: Object.entries(THINGS)
      .filter(([, thing]) => thing.toLowerCase().includes(needle))
      .map(([entityType]) => entityType),
    actions: Object.entries(VERBS)
      .filter(([, verb]) => verb.toLowerCase().includes(needle))
      .map(([action]) => action),
  };
}

/** A name from the recorded details, if there's an obvious one. */
export function whatOf(diff: unknown): string | null {
  if (!diff || typeof diff !== "object" || Array.isArray(diff)) return null;
  const record = diff as Record<string, unknown>;
  for (const key of ["title", "name", "number", "caption", "label", "to"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 80);
  }
  const before = record.before;
  if (before && typeof before === "object" && !Array.isArray(before)) return whatOf(before);
  return null;
}
