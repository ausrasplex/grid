import { defineBlock } from "@grid/core";

// Assets (docs/assets-block.md): the business's tools and gear with QR tags.
// Part 1: assets, categories with their own fields, tags and sticker
// sheets, and scan to open. Part 2: custody (check out, return, take over)
// and the movement history. Part 3: faults (Do not use, the repair steps)
// and lost or stolen. Part 4: inspections and servicing (routines, the log,
// bookings, Overdue). Vehicles come later.
export default defineBlock({
  id: "assets",
  name: "Assets",
  version: "1.0.0",
  description: "Your tools and gear with QR tags: who has what, faults and Do not use, test & tag and inspection due dates.",
  dependsOn: ["companies", "templates", "projects", "materials"],
  permissions: [
    { key: "assets.view", label: "See assets", description: "And scan their tags" },
    { key: "assets.custody", label: "Check gear out and in for yourself", description: "And take over gear someone else has" },
    { key: "assets.assign", label: "Check gear out to others and move it between places" },
    { key: "assets.faults.report", label: "Report faults and lost gear" },
    { key: "assets.faults.manage", label: "Look after faults", description: "Acknowledge, repair and close them. Told about faults and lost gear" },
    { key: "assets.lost.retire", label: "Retire lost gear for good" },
    { key: "assets.inspections.record", label: "Log tests, inspections and services", description: "And book them in" },
    { key: "assets.manage", label: "Add and change assets", description: "Assets, categories and printing tags" },
    // Owners and Admins only (no grants); Put back is Admins only. docs/recently-deleted.md.
    { key: "assets.delete", label: "Delete assets", description: "Removed for good, with photos and history, once Recently deleted runs out" },
  ],
  grants: {
    FOREMAN: ["assets.view", "assets.custody", "assets.assign", "assets.faults.report", "assets.faults.manage", "assets.inspections.record", "assets.manage"],
    EMPLOYEE: ["assets.view", "assets.custody", "assets.faults.report"],
    VIEWER: ["assets.view"],
  },
  menus: [
    { id: "assets.list", slot: "sidebar.main", label: "Assets", icon: "wrench", href: "/assets", permission: "assets.view", prominence: "main", order: 45 },
    { id: "assets.faults", slot: "sidebar.main", label: "Faults", icon: "wrench", href: "/assets/faults", permission: "assets.faults.manage", order: 46 },
    { id: "assets.categories", group: "Materials & assets", keywords: ["equipment", "tools", "test and tag", "reminders", "fields"], slot: "settings.company", label: "Asset categories", icon: "wrench", href: "/assets/categories", permission: "assets.manage", order: 58 },
  ],
  routes: async () => (await import("./routes")).routes,
  homeWidgets: [
    {
      id: "assets.attention",
      name: "Tools and gear",
      description: "Gear that needs something done: faults, lost, tests due and things not seen lately. (Needs attention shows these too.)",
      icon: "wrench",
      permission: "assets.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
    },
  ],
  fileAccess: async () => (await import("./service")).canReadAssetFile,
  // A scanned barcode linked to an asset, or a tag code typed in (the one scanner, docs/navigation.md §7a).
  scanLookup: async () => (await import("./service")).scanLookup,
  // Deleted assets once Recently deleted runs out, a deleted job, and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeDeleted: (await import("./deleting")).purgeDeleted, companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  // Gear left at a site keeps it from being deleted; Settings › Recently deleted (docs/recently-deleted.md).
  inUse: async () => (await import("./deleting")).inUse,
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
  levelUsage: async () => (await import("./purge")).levelUsage,
  // Moving a job to another floor: what it has there goes too.
  jobAreaMove: async () => (await import("./move")).jobAreaMove,
  jobs: async () => ({
    // Every morning: gear whose test & tag (or another must-pass routine) went past due becomes Overdue, and Owners and Foremen
    // get one email; then reminders 14 days before a test is due, gear just gone "not seen", and "still got it?" (part 5).
    "assets.morning": {
      handler: async () => {
        const inspections = await import("./inspections");
        await inspections.morningCheck();
        await inspections.dueSoonReminders();
        await (await import("./seen")).morningSightings();
      },
      schedule: "0 6 * * *",
    },
  }),
  // A scanned tag (/go/<code>) opens the asset.
  routeTargets: {
    // ?scanned=1: the page counts it as seen (part 5).
    Asset: (id) => `/assets/${id}?scanned=1`,
  },
});
