import { defineBlock } from "@grid/core";

// Kits (docs/kits-block.md): saved bundles of quote lines for jobs you do
// over and over, like "Replace downlight". Add one to a quote, say how many,
// and every line goes in priced from the price list that day. The list and
// its settings are at Settings › Kits.
export default defineBlock({
  id: "kits",
  name: "Kits",
  version: "1.0.0",
  description: "Saved bundles of labour and materials for jobs you do over and over. Add a Kit to a quote, say how many, and it's priced.",
  dependsOn: ["quotes", "materials"],
  permissions: [
    { key: "kits.view", label: "See Kits", description: "And add them to quotes they can write" },
    { key: "kits.manage", label: "Change Kits", description: "Make, change and remove Kits, and change Settings › Kits" },
  ],
  // The Owner gets everything. Foremen can use Kits on the quotes they draft.
  grants: {
    FOREMAN: ["kits.view"],
  },
  menus: [{ id: "kits.list", group: "Clients & quotes", keywords: ["bundles", "templates", "labour rates", "markup", "margin"], slot: "settings.company", label: "Kits", icon: "clipboard", href: "/kits", permission: "kits.view", order: 51 }],
  // Where Standards are used on its things, for a clause's "Used on" (docs/standards-block.md).
  standardsUsedOn: async () => (await import("./standards-used")).standardsUsedOn,
  routes: async () => (await import("./routes")).routes,
  // How Kits show on quotes, for the quotes Block (it doesn't import this one).
  kitSettings: async () => (await import("./service")).kitSettingsInfo,
  cleanup: async () => {
    const purge = await import("./purge");
    return { companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany };
  },
});
