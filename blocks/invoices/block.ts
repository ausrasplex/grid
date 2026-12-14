import { app, defineBlock } from "@grid/core";

// Invoices (docs/invoices-block.md): tax invoices from finished jobs and
// their accepted quotes, approved by the Owner, numbered, emailed with the
// PDF, and paid. The xero Block can number, send and track them in Xero.
export default defineBlock({
  id: "invoices",
  name: "Invoices",
  version: "1.0.0",
  description: "Tax invoices from your finished jobs and accepted quotes: a draft is ready when you finish the job, you check it and send it with your logo on the PDF, and track what's been paid. Clients get a receipt when it's paid. Works with Xero if you use it.",
  // Quotes: tax settings, tax codes, the money maths and what each job's quotes agreed.
  // Scheduling (core): weeks for This week's earnings.
  dependsOn: ["projects", "clients", "quotes", "templates", "sending", "scheduling", "materials"],
  permissions: [
    { key: "invoices.view", label: "See invoices" },
    { key: "invoices.create", label: "Make and change draft invoices", description: "Lines, notes and what's attached from the job" },
    { key: "invoices.send", label: "Approve and send invoices", description: "Approve, email, add payments, send receipts, void, and the files link" },
    { key: "invoices.settings", label: "Change the invoicing settings", description: "Numbers, days to pay, how to pay and Send with" },
    // Owners and Admins only (no grants); Put back is Admins only. Drafts can be deleted by whoever makes them. docs/recently-deleted.md.
    // Owners and Admins only (no grants): money the business makes. docs/home-widgets.md.
    { key: "invoices.earnings.view", label: "See earnings", description: "This week's earnings on Home: payments that came in this week, part payments too, ex tax, against the weekly goal" },
    { key: "invoices.delete", label: "Delete voided invoices", description: "Approved invoices are tax records: only once voided. Removed for good once Recently deleted runs out" },
  ],
  grants: {
    FOREMAN: ["invoices.view", "invoices.create"],
  },
  menus: [
    { id: "invoices.list", slot: "sidebar.main", label: "Invoices", icon: "dollar", href: "/invoices", permission: "invoices.view", prominence: "main", order: 31 },
    { id: "invoices.settings", group: "Finance", keywords: ["invoices", "payment terms", "bank details", "receipts", "numbering"], slot: "settings.company", label: "Invoicing", icon: "dollar", href: "/invoices/settings", permission: "invoices.settings", order: 54 },
  ],
  // Settings › Document templates: the invoice and its receipt (docs/invoices-block.md §3b).
  documentTypes: [
    { id: "invoices.invoice", name: "Invoice", permission: "invoices.view", load: async () => (await import("./doc")).invoiceParts },
    { id: "invoices.receipt", name: "Receipt", permission: "invoices.view", load: async () => (await import("./doc")).receiptParts },
    // Emails to clients, designed in Settings › Email templates (docs/templates-block.md "Email templates").
    { id: "invoices.invoiceEmail", name: "Invoice sent", kind: "email", load: async () => (await import("./emails")).invoiceEmail },
    { id: "invoices.copyEmail", name: "Invoice sent again", kind: "email", load: async () => (await import("./emails")).copyEmail },
    { id: "invoices.reminderEmail", name: "Overdue reminder", kind: "email", load: async () => (await import("./emails")).reminderEmail },
    { id: "invoices.receiptEmail", name: "Receipt", kind: "email", load: async () => (await import("./emails")).receiptEmail },
    { id: "invoices.filesEmail", name: "Photos and files link (with Xero)", kind: "email", load: async () => (await import("./emails")).filesEmail },
    { id: "invoices.filesCodeEmail", name: "Code to open photos and files", kind: "email", load: async () => (await import("./emails")).filesCodeEmail },
  ],
  // Where Standards are used on its things, for a clause's "Used on" (docs/standards-block.md).
  standardsUsedOn: async () => (await import("./standards-used")).standardsUsedOn,
  routes: async () => (await import("./routes")).routes,
  // The Jobs table's Filters dialog (docs/stage-2-projects.md "The Jobs table").
  jobFilters: async () => (await import("./job-filters")).jobFilters,
  // The files link, /i/<token>: the approved invoice and its attachments, opened with an emailed code (docs/invoices-block.md §3d).
  publicRoutes: async () => (await import("./public")).publicRoutes,
  // Home widget (docs/home-widgets.md). Drawn by ui/EarningsWidget.tsx.
  homeWidgets: [
    {
      id: "invoices.earnings",
      name: "This week's earnings",
      description: "Payments that came in this week (part payments too), ex GST, against the business's weekly goal.",
      icon: "dollar",
      permission: "invoices.earnings.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      defaultOrder: 70,
      companySettings: [{ key: "weeklyEarningsGoal", label: "Weekly goal (ex GST)", type: "money", minimum: 0, defaultValue: null }],
      // Expected this week: an estimate from this week's confirmed visits (docs/home-widgets.md).
      settings: [{ key: "showExpected", label: "Show what this week's jobs could add (an estimate)", type: "toggle", defaultValue: true }],
    },
  ],
  fileAccess: async () => (await import("./service")).canReadInvoiceFile,
  routeTargets: {
    Invoice: (id) => `/invoices/${id}`,
  },
  // Deleted invoices once Recently deleted runs out, a deleted job, and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeDeleted: (await import("./deleting")).purgeDeleted, companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  // A job, client or quote with invoices isn't deleted (docs/recently-deleted.md).
  inUse: async () => (await import("./deleting")).inUse,
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
  jobs: async () => ({
    // A paid invoice's receipt, emailed to the client (Settings › Invoicing › Email a receipt when paid).
    "invoices.receipt": {
      handler: async (data) => (await import("./receipts")).autoReceipt(String(data.companyId), String(data.invoiceId)),
      retryLimit: 2,
    },
  }),
  on: {
    // A finished job gets its draft (Settings › Invoicing › Make a draft when a job is finished).
    "projects.completed": async (payload, meta) => (await import("./service")).jobCompleted(payload as { projectId: string }, meta),
    // Paid in full, in Grid or read back from Xero: the receipt goes in the background (PDF and email take a few seconds).
    "invoices.paid": async (payload, meta) => {
      if (meta.companyId) await app().jobs.send("invoices.receipt", { companyId: meta.companyId, invoiceId: (payload as { invoiceId: string }).invoiceId });
    },
  },
  emits: ["invoices.created", "invoices.approved", "invoices.retry", "invoices.voided", "invoices.paid", "invoices.sendAgain"],
});
