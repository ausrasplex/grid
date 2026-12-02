import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "projects",
  // Pages at /jobs/...: the screens say "job", the code says "project".
  address: "jobs",
  name: "Jobs",
  version: "1.0.0",
  description: "Jobs on sites: what each job covers, job numbers, finishing and reopening, and Jump to search. Part of the core.",
  required: true,
  dependsOn: ["companies", "clients", "sites"],
  permissions: [
    { key: "projects.view", label: "See jobs" },
    { key: "projects.create", label: "Start jobs" },
    { key: "projects.edit", label: "Change job details and what a job covers" },
    { key: "projects.complete", label: "Finish, reopen and archive jobs, and see what they store" },
    // Owners and Admins only (no grants); Put back is Admins only. docs/stage-2-projects.md "Deleting a job".
    { key: "projects.delete", label: "Delete empty jobs", description: "Only a job with nothing in it, set up by mistake. It's removed for good once Recently deleted runs out" },
  ],
  grants: {
    FOREMAN: ["projects.view", "projects.create", "projects.edit", "projects.complete"],
    EMPLOYEE: ["projects.view"],
    VIEWER: ["projects.view"],
  },
  menus: [
    // Every job in one searchable table, with what each holds (phase 2e).
    { id: "projects.table", slot: "sidebar.main", label: "Jobs", icon: "job", href: "/jobs", permission: "projects.view", order: 15 },
    { id: "projects.search", slot: "header.actions", label: "Search", icon: "search", href: "/jobs/search", permission: "projects.view", order: 5 },
  ],
  routes: async () => (await import("./routes")).routes,
  // Home widgets (docs/home-widgets.md). Drawn by ui/HomeWidgets.tsx.
  homeWidgets: [
    {
      id: "projects.overview",
      name: "Overview",
      description: "How many active jobs you have, and on how many sites.",
      icon: "grid",
      permission: "projects.view",
      sizes: ["normal", "wide"],
      defaultSize: "wide",
      defaultOrder: 10,
    },
    {
      id: "projects.onSiteNow",
      name: "On site now",
      description: "The visit you're on right now, with Carry on; a greeting when nothing's on.",
      icon: "pin",
      permission: "projects.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      defaultOrder: 20,
    },
    {
      id: "projects.activeJobs",
      name: "Active jobs",
      description: "Your active jobs, the ones you used last first, with when each is booked.",
      icon: "job",
      permission: "projects.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      defaultOrder: 60,
    },
    {
      id: "projects.activeJobsNumber",
      name: "Active jobs (number)",
      description: "One big number: active jobs, and on how many sites.",
      icon: "job",
      permission: "projects.view",
      sizes: ["normal"],
      defaultSize: "normal",
    },
  ],
  // Deleted jobs go through purgeProject (lib/cleanup.ts), and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  routeTargets: {
    Project: (id) => `/jobs/${id}`,
  },
  emits: ["projects.created", "projects.completed", "projects.reopened", "projects.archived", "projects.restored"],
  levelUsage: async () => (await import("./service")).levelUsage,
  // What still uses a client or site (its jobs), so neither is deleted from under a job.
  inUse: async () => (await import("./purge")).inUse,
  // Settings › Recently deleted: deleted jobs, with Put back.
  recentlyDeleted: async () => (await import("./delete")).recentlyDeleted,
  on: {
    // Jobs keep a copy of the client's name (lists, search, the Sites list).
    "clients.renamed": async (payload) => (await import("./service")).clientRenamed(payload),
    // A quote's answer moves its Quoting job along (phase 4c). Events, so Jobs doesn't depend on Quotes.
    "quotes.accepted": async (payload, meta) => (await import("./service")).quotingOutcome(payload, meta, "WON"),
    "quotes.declined": async (payload, meta) => (await import("./service")).quotingOutcome(payload, meta, "NOT_WON"),
    "quotes.withdrawn": async (payload, meta) => (await import("./service")).quotingOutcome(payload, meta, "NOT_WON"),
    "quotes.reopened": async (payload, meta) => (await import("./service")).quotingOutcome(payload, meta, "QUOTING"),
    // Forget a deleted floor as anyone's "last area" on a job.
    "sites.level.deleted": async (payload) => (await import("./service")).levelDeleted(payload),
  },
});
