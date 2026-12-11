import { defineBlock } from "@grid/core";

// Reports (docs/reports-block.md): inspection and defect reports on a job.
// Each item is one issue with its photos, a Title, a Severity tag, where it
// is, notes and the Standards it breaks. Settings › Reports keeps the
// business's Titles, Severity tags and Standards books.
export default defineBlock({
  id: "reports",
  name: "Reports",
  version: "1.0.0",
  description: "Inspection and defect reports: each issue with its photos, a title, how bad it is, where it is and the Standards it breaks.",
  dependsOn: ["projects", "photos"],
  permissions: [
    { key: "reports.view", label: "See reports" },
    { key: "reports.edit", label: "Make and change reports", description: "Drafts: items, photos, Standards and notes" },
    { key: "reports.issue", label: "Issue and email reports", description: "Freeze a revision and send it to the client" },
    { key: "reports.delete", label: "Delete reports", description: "They wait in Recently deleted first" },
    { key: "reports.settings", label: "Change the report settings", description: "Titles, Severity tags, Standards books and the Checklist switch" },
  ],
  grants: {
    FOREMAN: ["reports.view", "reports.edit", "reports.issue"],
    EMPLOYEE: ["reports.view", "reports.edit"],
    VIEWER: ["reports.view"],
  },
  menus: [
    {
      id: "reports.settings",
      group: "Jobs",
      keywords: ["inspection", "defect", "severity", "standards", "AS/NZS", "titles"],
      slot: "settings.company",
      label: "Reports",
      icon: "clipboard",
      href: "/reports/settings",
      permission: "reports.settings",
      order: 53,
    },
  ],
  routes: async () => (await import("./routes")).routes,
  // When a report is issued, the Checklist Block adds its items (docs/reports-block.md "The Checklist").
  emits: ["reports.created", "reports.issued"],
  inUse: async () => (await import("./deleting")).inUse,
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
  jobAreaMove: async () => (await import("./deleting")).jobAreaMove,
  cleanup: async () => {
    const deleting = await import("./deleting");
    return {
      purgeDeleted: deleting.purgeDeleted,
      purgeProject: deleting.purgeProject,
      companyUsage: deleting.companyUsage,
      purgeCompany: deleting.purgeCompany,
    };
  },
});
