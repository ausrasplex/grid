import { defineBlock } from "@grid/core";

// Materials (docs/materials-block.md §1): the business's own list of the
// things it installs, with a photo or colour swatch, brand, model, finish,
// trade and family. Core, so Quotes (the price list adds the money) and the
// Handover Block can both rely on it.
export default defineBlock({
  id: "materials",
  name: "Materials",
  version: "1.0.0",
  description: "The things you install: photo, brand, model, finish and trade, kept once and used by quotes and handover sheets. Part of the core.",
  required: true,
  dependsOn: ["companies"],
  permissions: [
    { key: "materials.view", label: "See materials" },
    { key: "materials.manage", label: "Add and change materials", description: "Materials, their photos, brands, families and categories" },
    // Owners and Admins only by default, like the quote's costs and margins.
    { key: "materials.costs.view", label: "See material costs", description: "What each material costs you, its suppliers' prices and the price history" },
    { key: "materials.import", label: "Import supplier price lists", description: "Suppliers, their price list files, and which supplier each material is bought from" },
    // Owners and Admins only by default (docs/materials-block.md §8).
    { key: "materials.markups.manage", label: "Set materials markups", description: "The business markup, a markup per category and the order markups are used in" },
  ],
  grants: {
    FOREMAN: ["materials.view", "materials.manage"],
    EMPLOYEE: ["materials.view"],
    VIEWER: ["materials.view"],
  },
  menus: [
    { id: "materials.list", group: "Materials & assets", keywords: ["products", "fittings", "swatches", "trades"], slot: "settings.company", label: "Materials", icon: "package", href: "/materials", permission: "materials.view", order: 48 },
    // Its own page (decided Nov 2026, UI Tweaks): materials, the price list and assets all use brands.
    { id: "materials.suppliers", group: "Materials & assets", keywords: ["wholesalers", "price list", "import", "costs", "trade prices"], slot: "settings.company", label: "Suppliers", icon: "truck", href: "/materials/suppliers", permission: "materials.costs.view", order: 48.5 },
    { id: "materials.markups", group: "Materials & assets", keywords: ["markup", "margin", "sell price", "profit", "category markup", "order"], slot: "settings.company", label: "Markups", icon: "percent", href: "/materials/markups", permission: "materials.markups.manage", order: 48.7 },
    { id: "materials.brands", group: "Materials & assets", keywords: ["makes", "manufacturers", "support"], slot: "settings.company", label: "Brands", icon: "tag", href: "/brands", permission: "materials.view", order: 49 },
  ],
  routes: async () => (await import("./routes")).routes,
  fileAccess: async () => (await import("./service")).canReadMaterialFile,
  // Deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany };
  },
  routeTargets: {
    Material: (id) => `/materials/${id}`,
  },
  emits: ["materials.changed", "materials.costsChanged"],
});
