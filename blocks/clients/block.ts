import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "clients",
  name: "Clients",
  version: "1.0.0",
  description: "The people and businesses you work for: one list for jobs and quotes. Part of the core.",
  required: true,
  // templates: your own business's phone, email and address for Share our card.
  dependsOn: ["companies", "templates"],
  permissions: [
    { key: "clients.view", label: "See clients", description: "The client list, with contact details" },
    { key: "clients.add", label: "Add clients", description: "When starting a job or writing a quote" },
    { key: "clients.edit", label: "Change client details", description: "Fix names, phones, emails and businesses, and update matches when importing" },
    { key: "clients.manage", label: "Export the list and change lead sources", description: "Download the whole list, share your business card, and the \"How did they find you?\" list" },
    // Owners and Admins only (no grants); Put back is Admins only. docs/recently-deleted.md.
    { key: "clients.delete", label: "Delete clients", description: "Only a client with no jobs, quotes or invoices, or a business with nobody at it. Removed for good once Recently deleted runs out" },
  ],
  grants: {
    FOREMAN: ["clients.view", "clients.add", "clients.edit"],
  },
  menus: [{ id: "clients.list", group: "Clients & quotes", keywords: ["customers", "contacts", "lead sources", "import", "export"], slot: "settings.company", label: "Clients", icon: "users", href: "/clients", permission: "clients.view", order: 45 }],
  routes: async () => (await import("./routes")).routes,
  // Deleted clients once Recently deleted runs out, and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeDeleted: (await import("./deleting")).purgeDeleted, companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany };
  },
  // A client business isn't deleted while anyone's at it; Settings › Recently deleted (docs/recently-deleted.md).
  inUse: async () => (await import("./deleting")).inUse,
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
  emits: ["clients.renamed"],
});
