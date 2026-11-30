import { defineBlock } from "@grid/core";

// Business email (docs/business-email.md): a business sends its quotes,
// invoices, handover links and alerts through its own email server, so they
// come from its own address. Until it has one (or while it's off), Grid
// sends them through the server's email as "<Business> via Grid". Core:
// every business sends email, so it's always there.
export default defineBlock({
  id: "sending",
  name: "Business email",
  version: "1.0.0",
  description: "Send quotes, invoices and alerts from your business's own email address. Part of the core.",
  required: true,
  dependsOn: ["companies"],
  permissions: [
    {
      key: "sending.email.manage",
      label: "Set up the business's email",
      description: "The email server quotes, invoices and alerts are sent from. Owners by default",
    },
  ],
  menus: [{ id: "sending.email", slot: "settings.company", label: "Business email", icon: "mail", href: "/sending", permission: "sending.email.manage", order: 15 }],
  routes: async () => (await import("./routes")).routes,
  // Settings only (no files): they go with a deleted business.
  cleanup: async () => ({ purgeCompany: (await import("./service")).purgeCompanyEmail }),
});
