import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "markups",
  name: "Markups & measuring",
  version: "1.0.0",
  description: "Draw on plans (pen, highlighter, text, arrows, boxes, clouds) and measure lengths and areas once the sheet's scale is set.",
  dependsOn: ["plans"],
  permissions: [
    { key: "markups.view", label: "See markups and measurements" },
    { key: "markups.add", label: "Draw markups, measure and set a sheet's scale", description: "And change or delete your own markups" },
    { key: "markups.manage", label: "Change or delete anyone's markups" },
  ],
  grants: {
    FOREMAN: ["markups.view", "markups.add", "markups.manage"],
    EMPLOYEE: ["markups.view", "markups.add"],
    VIEWER: ["markups.view"],
  },
  menus: [
    // Settings › Icons (phase 4c part 3).
    { id: "markups.icons", group: "Jobs", keywords: ["plans", "symbols", "custom icons", "take-off"], slot: "settings.company", label: "Icons", icon: "pin", href: "/markups/icons", permission: "markups.manage", order: 56 },
  ],
  routes: async () => (await import("./routes")).routes,
  // Recently deleted running out (none here), and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  // A shared plan link or a plan PDF: markups and icons on the chosen layers.
  planDrawing: async () => (await import("./drawing")).planDrawing,
  // The handover list's Bring in: icons counted per level (docs/materials-block.md §2).
  jobMaterials: async () => (await import("./job-materials")).jobMaterials,
  emits: ["markups.added"],
  on: {
    // A sheet layer was deleted: its markups and icons go back on Default.
    "plans.layerDeleted": async (payload) => (await import("./service")).layerDeleted(payload as never),
  },
});
