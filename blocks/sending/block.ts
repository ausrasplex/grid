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
  description: "Send quotes, invoices and alerts from your business's own email address, and see when clients open them. Part of the core.",
  required: true,
  dependsOn: ["companies"],
  permissions: [
    {
      key: "sending.email.manage",
      label: "Set up the business's email",
      description: "The email server quotes, invoices and alerts are sent from. Owners by default",
    },
    {
      key: "sending.address.manage",
      label: "Set up the business's web address",
      description: "The business's own address for Grid (e.g. app.yourbusiness.com.au), where only its team signs in. Owners by default",
    },
  ],
  menus: [
    // Settings › Business › Domain & mail server (renamed from Email & web address, Dec 2026).
    { id: "sending.email", group: "Company", keywords: ["SMTP", "email server", "mail server", "domain", "web address", "sign-in address", "from address"], slot: "settings.company", label: "Domain & mail server", icon: "mail", href: "/sending", permission: "sending.email.manage", activeFor: ["/sending"], order: 15 },
    // Settings › Emails › Email tracking (moved off the mail server page, Dec 2026).
    { id: "sending.tracking", group: "Emails", keywords: ["tracking", "opened", "link clicks", "privacy", "pixel"], slot: "settings.company", label: "Email tracking", icon: "eye", href: "/sending/tracking", permission: "sending.email.manage", order: 44 },
  ],
  routes: async () => (await import("./routes")).routes,
  // The invisible picture and the links in tracked client emails (docs/business-email.md "Email tracking").
  publicRoutes: async () => (await import("./public")).publicRoutes,
  // Settings and tracked emails (no files): they go with a deleted business,
  // and a deleted job's tracked emails go with it.
  cleanup: async () => {
    const [{ purgeCompanyEmail }, { purgeProjectEmails }, { purgeCompanyAddresses }] = await Promise.all([import("./service"), import("./tracking"), import("./addresses")]);
    return {
      purgeCompany: async (companyId: string) => {
        await purgeCompanyEmail(companyId);
        await purgeCompanyAddresses(companyId);
      },
      purgeProject: purgeProjectEmails,
    };
  },
});
