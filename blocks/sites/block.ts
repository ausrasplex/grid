import { defineBlock } from "@grid/core";

export default defineBlock({
  id: "sites",
  name: "Sites",
  version: "1.0.0",
  description: "Where work happens: sites, buildings and levels, the Sites list and site notes. Part of the core.",
  required: true,
  dependsOn: ["companies"],
  permissions: [
    { key: "sites.view", label: "See sites" },
    { key: "sites.create", label: "Create sites", description: "Managed sites like precincts and centres. House sites are made automatically from a job address." },
    { key: "sites.structure.edit", label: "Change buildings and levels", description: "Only on sites your company looks after" },
    // Owners and Admins only (no grants), docs/stage-2-projects.md "Archiving and deleting buildings and levels".
    {
      key: "sites.structure.remove",
      label: "Archive and delete buildings and levels",
      description: "Archive one that's gone or no longer looked after; delete only one never used. On sites your company looks after",
    },
    { key: "sites.notes.edit", label: "Edit site notes", description: "Access and hazard notes kept with the address" },
    // Owners and Admins only (no grants); Put back is Admins only. docs/recently-deleted.md.
    { key: "sites.delete", label: "Delete sites", description: "Only a site with no jobs, quotes or gear on it. Removed for good once Recently deleted runs out" },
  ],
  grants: {
    FOREMAN: ["sites.view", "sites.create", "sites.structure.edit", "sites.notes.edit"],
    EMPLOYEE: ["sites.view", "sites.notes.edit"],
    VIEWER: ["sites.view"],
  },
  menus: [
    {
      id: "sites.list",
      slot: "sidebar.main",
      label: "Sites",
      icon: "map",
      href: "/sites",
      permission: "sites.view",
      prominence: "primary",
      order: 10,
      // Screens inside a site or job highlight Sites (docs/navigation.md §5).
      activeFor: ["/jobs"],
    },
  ],
  routes: async () => (await import("./routes")).routes,
  // Deleted sites once Recently deleted runs out, and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeDeleted: (await import("./deleting")).purgeDeleted, companyUsage: purge.companyUsage, purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
  // A shared site isn't deleted from under another business; Settings › Recently deleted (docs/recently-deleted.md).
  inUse: async () => (await import("./deleting")).inUse,
  recentlyDeleted: async () => (await import("./deleting")).recentlyDeleted,
  // Moving a job to another floor: where people last were on the site follows it.
  jobAreaMove: async () => (await import("./move")).jobAreaMove,
  routeTargets: {
    Site: (id) => `/sites/${id}`,
  },
  emits: ["sites.created", "sites.building.converted", "sites.level.deleted"],
});
