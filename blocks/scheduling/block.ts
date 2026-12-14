import { defineBlock } from "@grid/core";

// Scheduling (docs/scheduling-block.md): visits on jobs, the Schedule
// (agenda) and "To be booked", tentative visits, warnings for clashes, a
// busy day and time off. Built for one person first: nothing to set up, and
// nothing to type beyond a date and a time. Core (decided Nov 2026): every
// business books visits, so it's always on.
export default defineBlock({
  id: "scheduling",
  // Pages at /schedule (the API stays at /api/scheduling).
  address: "schedule",
  name: "Scheduling",
  version: "1.0.0",
  description: "Book visits on jobs, see your week, and keep track of what still needs booking.",
  // Core: always on, can't be switched off in the Store.
  required: true,
  dependsOn: ["companies", "projects"],
  permissions: [
    { key: "scheduling.view", label: "See the schedule", description: "Visits on jobs, and the Schedule page" },
    { key: "scheduling.visits.book", label: "Book visits", description: "And change, cancel or mark them done" },
    { key: "scheduling.settings", label: "Change booking defaults", description: "The default visit length and working day" },
    { key: "scheduling.everyone.view", label: "See everyone's visits on Home", description: "Home's Today shows the whole business's day, with who each visit is for, not just your own" },
    // Owners and Admins only (no grants); Put back is Admins only. docs/recently-deleted.md.
    { key: "scheduling.visits.delete", label: "Delete visits", description: "For a visit booked by mistake (Cancel keeps it as history). Removed for good once Recently deleted runs out" },
  ],
  grants: {
    FOREMAN: ["scheduling.view", "scheduling.visits.book", "scheduling.settings", "scheduling.everyone.view"],
    EMPLOYEE: ["scheduling.view", "scheduling.visits.book"],
    VIEWER: ["scheduling.view"],
  },
  menus: [
    { id: "scheduling.schedule", slot: "sidebar.main", label: "Schedule", icon: "calendar", href: "/schedule", permission: "scheduling.view", prominence: "main", order: 35 },
    { id: "scheduling.settings", keywords: ["leave", "holidays", "away", "calendar", "time off"], slot: "settings.user", label: "Scheduling & time off", icon: "calendar", href: "/schedule/settings", permission: "scheduling.view", order: 30 },
    // The business's Booking defaults (Owner, Foreman), with the business's other settings.
    { id: "scheduling.defaults", group: "Jobs", keywords: ["visits", "booking", "calendar", "busy day", "hours"], slot: "settings.company", label: "Scheduling", icon: "calendar", href: "/schedule/defaults", permission: "scheduling.settings", order: 44 },
  ],
  routes: async () => (await import("./routes")).routes,
  // The Jobs table's Filters dialog (docs/stage-2-projects.md "The Jobs table").
  jobFilters: async () => (await import("./job-filters")).jobFilters,
  homeWidgets: [
    {
      id: "scheduling.today",
      name: "Today",
      description: "Today's visits still to do, in time order.",
      icon: "calendar",
      permission: "scheduling.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      defaultOrder: 30,
    },
    {
      id: "scheduling.thisWeek",
      name: "This week",
      description: "Monday to Sunday at a glance: each day's visits and any time away.",
      icon: "calendar",
      permission: "scheduling.view",
      sizes: ["wide", "normal"],
      defaultSize: "wide",
      defaultOrder: 50,
    },
    // Not on the built-in Home: added from + Add widget (docs/home-widgets.md "Fortnight" and "Calendar").
    {
      id: "scheduling.fortnight",
      name: "Fortnight",
      description: "This week and next, one week at a time: each day's visits and any time away.",
      icon: "calendar",
      permission: "scheduling.view",
      sizes: ["wide", "normal"],
      defaultSize: "wide",
    },
    {
      id: "scheduling.calendar",
      name: "Calendar",
      description: "The month with a dot for each visit. Tap a day to see what's booked.",
      icon: "calendar",
      permission: "scheduling.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
    },
  ],
  // "Active • Scheduled" on jobs, from their visits.
  jobSecondStatus: async () => (await import("./service")).secondStatusFor,
  // Finish job's warning: visits still booked (docs/stage-2-projects.md "Finishing with things left").
  jobLeftovers: async () => (await import("./service")).leftovers,
  // Home's On site now: your visit on right now, and what's next today (docs/stage-2-projects.md "On site now").
  whereNow: async () => (await import("./service")).whereNow,
  // What it holds for a job, so only an empty job can be deleted.
  inUse: async () => (await import("./purge")).inUse,
  // Rows only (no files): they go with a deleted job or business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeDeleted: (await import("./deleting")).purgeDeleted, companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
});
