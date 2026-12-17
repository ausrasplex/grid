import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "quotes",
  name: "Quotes",
  version: "1.0.0",
  description: "Quick quotes from your phone with your materials, labour rates and set prices, your logo on a proper PDF, emailed to the client. Accepted quotes become jobs.",
  dependsOn: ["clients", "materials", "sites", "projects", "templates", "signatures", "sending"],
  permissions: [
    { key: "quotes.view", label: "See quotes" },
    { key: "quotes.create", label: "Write quotes", description: "Draft and change quotes" },
    { key: "quotes.send", label: "Send quotes", description: "Email quotes to clients and mark them accepted or declined" },
    { key: "quotes.costs.view", label: "See costs and margins", description: "Costs, markups and the margin on each quote" },
    { key: "quotes.pricebook.manage", label: "Change labour and set prices" },
    { key: "quotes.settings.manage", label: "Change tax and currency settings" },
    // Owners and Admins only (no grants); Put back is Admins only. Never-sent drafts can be deleted by whoever can write quotes. docs/recently-deleted.md.
    { key: "quotes.delete", label: "Delete quotes", description: "Any quote, sent or accepted too, unless an invoice was made from it. Removed for good once Recently deleted runs out" },
  ],
  // The Owner gets everything. Estimators and foreman drafts come with teams.
  grants: {
    FOREMAN: ["quotes.view", "quotes.create"],
  },
  menus: [
    { id: "quotes.list", slot: "sidebar.main", label: "Quotes", icon: "dollar", href: "/quotes", permission: "quotes.view", prominence: "main", order: 30 },
    { id: "quotes.pricebook", group: "Clients & quotes", keywords: ["price list", "price book", "prices", "labour", "rates", "set prices", "call-out"], slot: "settings.company", label: "Labour & set prices", icon: "clipboard", href: "/quotes/price-list", permission: "quotes.view", order: 50 },
    { id: "quotes.tax", group: "Finance", keywords: ["GST", "tax", "currency", "quote numbers"], slot: "settings.company", label: "Tax & currency", icon: "dollar", href: "/quotes/settings", permission: "quotes.settings.manage", order: 52 },
    { id: "quotes.terms", group: "Clients & quotes", keywords: ["T&C", "conditions", "contract", "PDF"], slot: "settings.company", label: "Terms & conditions", icon: "file", href: "/quotes/terms", permission: "quotes.settings.manage", order: 53 },
    // Each person's own (Settings › You); shown while the Quotes Block is on.
    { id: "quotes.me", keywords: ["quotes", "markup", "view"], slot: "settings.user", label: "Quote screen", icon: "dollar", href: "/quotes/me", permission: "quotes.view", order: 30 },
  ],
  // The quote PDF and its templates (Settings › Document templates, docs/templates-block.md).
  documentTypes: [
    { id: "quotes.quote", name: "Quote", permission: "quotes.view", load: async () => (await import("./doc")).default },
    // Emails to clients, designed in Settings › Email templates (docs/templates-block.md "Email templates").
    { id: "quotes.sentEmail", name: "Quote sent", kind: "email", load: async () => (await import("./emails")).sentEmail },
    { id: "quotes.signedEmail", name: "Signed copy", kind: "email", load: async () => (await import("./emails")).signedEmail },
    { id: "quotes.codeEmail", name: "Code to sign a quote", kind: "email", load: async () => (await import("./emails")).codeEmail },
  ],
  // Where Standards are used on its things, for a clause's "Used on" (docs/standards-block.md).
  standardsUsedOn: async () => (await import("./standards-used")).standardsUsedOn,
  routes: async () => (await import("./routes")).routes,
  // The Jobs table's Filters dialog (docs/stage-2-projects.md "The Jobs table").
  jobFilters: async () => (await import("./job-filters")).jobFilters,
  // Another Block (Reports) starts a quote from plain lines (docs/reports-block.md "Quote from a report").
  quoteFromLines: async () => (await import("./from-lines")).quoteFromLines,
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
  ],
  // Deleted quotes once Recently deleted runs out, and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeDeleted: (await import("./deleting")).purgeDeleted, companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  // A job, client or site with quotes isn't deleted (docs/recently-deleted.md).
  inUse: async () => (await import("./deleting")).inUse,
  // A building or level with its quotes on it is never deleted (docs/stage-2-projects.md).
  placeUsage: async () => (await import("./deleting")).placeUsage,
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
  // The customer's private link (/q/<token>): view, sign or decline.
  publicRoutes: async () => (await import("./public")).publicRoutes,
  routeTargets: {
    Quote: (id) => `/quotes/${id}`,
  },
  fileAccess: async () => (await import("./service")).canReadQuoteFile,
  // The job's quotes as the client saw them, to go with an invoice (docs/invoices-block.md §3d).
  jobAttachables: async () => (await import("./attachables")).jobAttachables,
  // The handover list's Bring in: what accepted quotes agreed (docs/materials-block.md §2).
  // Price list items no longer stand for materials (§8, step 4), so there's no priceItemMaterials.
  jobMaterials: async () => (await import("./job-materials")).jobMaterials,
  emits: ["quotes.created", "quotes.sent", "quotes.accepted", "quotes.declined", "quotes.withdrawn", "quotes.voided", "quotes.reopened"],
  on: {
    // An empty job deleted or put back: its draft and voided quotes go and come back with it (docs/recently-deleted.md).
    "projects.deleted": async (payload, meta) => (await import("./deleting")).jobDeleted(payload as import("@grid/block-projects").ProjectDeletedEvent, meta),
    "projects.putBack": async (payload, meta) => (await import("./deleting")).jobPutBack(payload as import("@grid/block-projects").ProjectDeletedEvent, meta),
  },
});
