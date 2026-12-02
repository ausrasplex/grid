import { defineBlock } from "@grid/core";

// Home's widgets (docs/home-widgets.md): each person's own Home, the
// business's default Home and the Owner's on/off switches. Every Block can
// offer widgets (its manifest's `homeWidgets`); this Block keeps the layouts
// and offers the two that gather from other Blocks: Needs attention and
// Shortcuts. Part of the core, so it's always there.
export default defineBlock({
  id: "home",
  name: "Home",
  version: "1.0.0",
  description: "Your Home page's widgets: pick, arrange and size them. Part of the core.",
  required: true,
  dependsOn: ["users", "companies"],
  routes: async () => (await import("./routes")).routes,
  permissions: [
    {
      key: "home.widgets.manage",
      label: "Set up the business's Home widgets",
      description: "Settings › Widgets: the default Home new members start with, switch widgets off for everyone, and business-wide widget settings like the weekly earnings goal",
    },
  ],
  // Owners and Admins only (no grants).
  menus: [{ id: "home.widgets", slot: "settings.company", label: "Widgets", icon: "grid", href: "/settings/widgets", permission: "home.widgets.manage", order: 15 }],
  homeWidgets: [
    {
      id: "home.needsAttention",
      name: "Needs attention",
      description: "Tickets running out, quotes to follow up, gear not seen and anything else waiting on you.",
      icon: "bell",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      defaultOrder: 40,
    },
    {
      id: "home.shortcuts",
      name: "Shortcuts",
      description: "Quick links Blocks add, like My work.",
      icon: "link",
      sizes: ["normal"],
      defaultSize: "normal",
      defaultOrder: 80,
    },
  ],
  cleanup: async () => ({ purgeCompany: (await import("./service")).purgeCompanyHome }),
});
