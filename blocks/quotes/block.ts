import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "quotes",
  name: "Quotes",
  version: "1.0.0",
  description: "Quick quotes from your phone with a price list, your logo on a proper PDF, emailed to the client. Accepted quotes become jobs.",
  dependsOn: ["clients", "materials", "sites", "projects", "templates", "signatures", "sending", "scheduling"],
  permissions: [
    { key: "quotes.view", label: "See quotes" },
    { key: "quotes.create", label: "Write quotes", description: "Draft and change quotes" },
    { key: "quotes.send", label: "Send quotes", description: "Email quotes to clients and mark them accepted or declined" },
    { key: "quotes.costs.view", label: "See costs and margins", description: "Buy prices in the price list and the margin on each quote" },
    { key: "quotes.pricebook.manage", label: "Change the price list" },
    { key: "quotes.settings.manage", label: "Change tax and currency settings" },
    // Owners and Admins only (no grants); Put back is Admins only. Never-sent drafts can be deleted by whoever can write quotes. docs/recently-deleted.md.
    // Owners and Admins only (no grants): money the business makes. docs/home-widgets.md.
    { key: "quotes.earnings.view", label: "See earnings", description: "This week's earnings on Home: accepted quotes of jobs finished this week, ex tax, and the weekly goal" },
    { key: "quotes.delete", label: "Delete quotes", description: "Any quote, sent or accepted too, unless an invoice was made from it. Removed for good once Recently deleted runs out" },
  ],
  // The Owner gets everything. Estimators and foreman drafts come with teams.
  grants: {
    FOREMAN: ["quotes.view", "quotes.create"],
  },
  menus: [
    { id: "quotes.list", slot: "sidebar.main", label: "Quotes", icon: "dollar", href: "/quotes", permission: "quotes.view", prominence: "main", order: 30 },
    { id: "quotes.pricebook", group: "Clients & quotes", keywords: ["price book", "prices", "supplier", "labour", "items"], slot: "settings.company", label: "Price list", icon: "clipboard", href: "/quotes/price-list", permission: "quotes.view", order: 50 },
    { id: "quotes.tax", group: "Finance", keywords: ["GST", "tax", "currency", "quote numbers"], slot: "settings.company", label: "Tax & currency", icon: "dollar", href: "/quotes/settings", permission: "quotes.settings.manage", order: 52 },
    { id: "quotes.terms", group: "Clients & quotes", keywords: ["T&C", "conditions", "contract", "PDF"], slot: "settings.company", label: "Terms & conditions", icon: "file", href: "/quotes/terms", permission: "quotes.settings.manage", order: 53 },
    // Each person's own (Settings › You); shown while the Quotes Block is on.
    { id: "quotes.me", keywords: ["quotes", "markup", "view"], slot: "settings.user", label: "Quote screen", icon: "dollar", href: "/quotes/me", permission: "quotes.view", order: 30 },
  ],
  // The quote PDF and its templates (Settings › Document templates, docs/templates-block.md).
  documentTypes: [{ id: "quotes.quote", name: "Quote", permission: "quotes.view", load: async () => (await import("./doc")).default }],
  routes: async () => (await import("./routes")).routes,
  homeWidgets: [
    {
      id: "quotes.quotesOut",
      name: "Quotes out",
      description: "What your sent quotes add up to, and how many are waiting for an answer.",
      icon: "dollar",
      permission: "quotes.view",
      sizes: ["normal"],
      defaultSize: "normal",
    },
    {
      id: "quotes.earnings",
      name: "This week's earnings",
      description: "Accepted quotes of jobs finished this week, ex GST, against the business's weekly goal.",
      icon: "dollar",
      permission: "quotes.earnings.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      defaultOrder: 70,
      companySettings: [{ key: "weeklyEarningsGoal", label: "Weekly goal (ex GST)", type: "money", minimum: 0, defaultValue: null }],
    },
  ],
  // Deleted quotes once Recently deleted runs out, and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeDeleted: (await import("./deleting")).purgeDeleted, companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  // A job, client or site with quotes isn't deleted (docs/recently-deleted.md).
  inUse: async () => (await import("./deleting")).inUse,
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
  // The customer's private link (/q/<token>): view, sign or decline.
  publicRoutes: async () => (await import("./public")).publicRoutes,
  routeTargets: {
    Quote: (id) => `/quotes/${id}`,
  },
  fileAccess: async () => (await import("./service")).canReadQuoteFile,
  // The handover list's Bring in: what accepted quotes agreed, and the
  // material behind a price list item (docs/materials-block.md §2).
  jobMaterials: async () => (await import("./job-materials")).jobMaterials,
  priceItemMaterials: async () => (await import("./job-materials")).priceItemMaterials,
  on: {
    // A material item's name follows its material (Materials, core).
    "materials.changed": async (payload) => (await import("./service")).materialChanged(payload),
    // And its cost follows the material's (Materials keep costs, docs/materials-block.md §6).
    "materials.costsChanged": async (payload) => (await import("./service")).materialCostsChanged(payload),
  },
  emits: ["quotes.created", "quotes.sent", "quotes.accepted", "quotes.declined", "quotes.withdrawn", "quotes.voided", "quotes.reopened"],
});
