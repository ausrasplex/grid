import { defineBlock } from "@grid/core";

// Invoices (docs/invoices-block.md): tax invoices from finished jobs and
// their accepted quotes, approved by the Owner, numbered, emailed with the
// PDF, and paid. The xero Block can number, send and track them in Xero.
export default defineBlock({
  id: "invoices",
  name: "Invoices",
  version: "1.0.0",
  description: "Tax invoices from your finished jobs and accepted quotes: a draft is ready when you finish the job, you check it and send it with your logo on the PDF, and track what's been paid. Works with Xero if you use it.",
  // Quotes: tax settings, tax codes, the money maths and what each job's quotes agreed.
  dependsOn: ["projects", "clients", "quotes", "templates", "sending"],
  permissions: [
    { key: "invoices.view", label: "See invoices" },
    { key: "invoices.create", label: "Make and change draft invoices" },
    { key: "invoices.send", label: "Approve and send invoices", description: "Approve, email, add payments and void" },
    { key: "invoices.settings", label: "Change the invoicing settings", description: "Numbers, days to pay, how to pay and Send with" },
    // Owners and Admins only (no grants); Put back is Admins only. Drafts can be deleted by whoever makes them. docs/recently-deleted.md.
    { key: "invoices.delete", label: "Delete voided invoices", description: "Approved invoices are tax records: only once voided. Removed for good once Recently deleted runs out" },
  ],
  grants: {
    FOREMAN: ["invoices.view", "invoices.create"],
  },
  menus: [
    { id: "invoices.list", slot: "sidebar.main", label: "Invoices", icon: "dollar", href: "/invoices", permission: "invoices.view", prominence: "main", order: 31 },
    { id: "invoices.settings", slot: "settings.company", label: "Invoicing", icon: "dollar", href: "/invoices/settings", permission: "invoices.settings", order: 54 },
  ],
  routes: async () => (await import("./routes")).routes,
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
  on: {
    // A finished job gets its draft (Settings › Invoicing › Make a draft when a job is finished).
    "projects.completed": async (payload, meta) => (await import("./service")).jobCompleted(payload as { projectId: string }, meta),
  },
  emits: ["invoices.created", "invoices.approved", "invoices.retry", "invoices.voided", "invoices.paid"],
});
