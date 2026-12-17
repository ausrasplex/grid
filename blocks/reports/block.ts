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
  // Templates draw the PDF and the email; Sending tracks it; Clients and the Wallet (credentials) fill in who.
  dependsOn: ["projects", "photos", "templates", "sending", "clients", "credentials"],
  permissions: [
    { key: "reports.view", label: "See reports" },
    { key: "reports.edit", label: "Make and change reports", description: "Drafts: items, photos, Standards and notes" },
    { key: "reports.issue", label: "Send reports", description: "Email a report to the client, or mark it sent: that version is frozen and kept" },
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
  // Settings › Document templates and Email templates (docs/reports-block.md "The PDF", "Sending").
  documentTypes: [
    { id: "reports.report", name: "Report", permission: "reports.view", load: async () => (await import("./doc")).reportParts },
    { id: "reports.sentEmail", name: "Report sent", kind: "email", load: async () => (await import("./emails")).sentEmail },
  ],
  // Where Standards are used on its things, for a clause's "Used on" (docs/standards-block.md).
  standardsUsedOn: async () => (await import("./standards-used")).standardsUsedOn,
  routes: async () => (await import("./routes")).routes,
  // The Jobs table's Filters dialog (docs/stage-2-projects.md "The Jobs table").
  jobFilters: async () => (await import("./job-filters")).jobFilters,
  // Kept PDFs of sent versions.
  fileAccess: async () => (await import("./attachables")).canReadReportFile,
  // Sent reports can go with the job's invoice.
  jobAttachables: async () => (await import("./attachables")).jobAttachables,
  // When a report is issued, the Checklist Block adds its items (docs/reports-block.md "The Checklist").
  emits: ["reports.created", "reports.issued"],
  inUse: async () => (await import("./deleting")).inUse,
  placeUsage: async () => (await import("./deleting")).placeUsage,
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
