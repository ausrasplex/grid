import { defineBlock } from "@grid/core";

// Xero (docs/invoices-block.md §4–§5): connects the business's Xero, so
// Settings › Invoicing › Send with can hand invoices to Xero: Xero numbers,
// emails and tracks them, or keeps a copy of the ones Grid sends and tells
// Grid when they're paid.
export default defineBlock({
  id: "xero",
  name: "Xero",
  version: "1.0.0",
  description: "Connect your Xero: approved invoices go straight into Xero, and when they're paid there, Grid shows it on the job.",
  dependsOn: ["invoices", "quotes"],
  permissions: [{ key: "xero.manage", label: "Connect and set up Xero", description: "The Xero app, Connect and Disconnect, and matching tax rates and accounts" }],
  menus: [{ id: "xero.settings", group: "Finance", keywords: ["accounting", "sync", "connect"], slot: "settings.company", label: "Xero", icon: "link", href: "/xero/settings", permission: "xero.manage", order: 55 }],
  routes: async () => (await import("./routes")).routes,
  publicRoutes: async () => (await import("./public")).publicRoutes,
  cleanup: async () => {
    const purge = await import("./purge");
    return { companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany };
  },
  jobs: async () => ({
    // An approved invoice that couldn't get to Xero straight away.
    "xero.push": {
      handler: async (data) => (await import("./service")).pushInvoice(String(data.companyId), String(data.invoiceId)),
      retryLimit: 2,
    },
    // One invoice a webhook said changed.
    "xero.syncOne": {
      handler: async (data) => (await import("./service")).checkOne(String(data.companyId), String(data.invoiceId), String(data.externalId)),
      retryLimit: 2,
    },
    // Every 30 minutes: waiting invoices tried again, payments read back.
    "xero.sync": {
      handler: async () => (await import("./service")).checkAll(),
      schedule: "*/30 * * * *",
      expireInSeconds: 20 * 60,
    },
  }),
  on: {
    "invoices.approved": async (payload, meta) => (await import("./service")).invoiceApproved(payload as { invoiceId: string }, meta.companyId),
    "invoices.retry": async (payload, meta) => (await import("./service")).invoiceApproved(payload as { invoiceId: string }, meta.companyId),
    "invoices.sendAgain": async (payload, meta) => (await import("./service")).invoiceSendAgain(payload as { invoiceId: string }, meta.companyId),
    "invoices.voided": async (payload, meta) => (await import("./service")).invoiceVoided(payload as { invoiceId: string }, meta.companyId),
  },
});
