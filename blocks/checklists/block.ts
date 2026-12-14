import { defineBlock } from "@grid/core";

// A to-do list on each job (docs/stage-2-projects.md "Job checklist"):
// anyone who can see the job ticks items off, and each tick records who and
// when. Adding, renaming and removing items is its own permission, so a
// custom role (an Apprentice, say) can tick without changing the list.
export default defineBlock({
  id: "checklists",
  name: "Checklist",
  version: "1.0.0",
  description: "A to-do list on each job: tick things off as they're done, with who and when.",
  dependsOn: ["projects"],
  permissions: [
    { key: "checklists.items.tick", label: "Tick checklist items", description: "And untick them, on jobs they can see" },
    { key: "checklists.items.manage", label: "Add and remove checklist items", description: "And rename them" },
  ],
  grants: {
    FOREMAN: ["checklists.items.tick", "checklists.items.manage"],
    EMPLOYEE: ["checklists.items.tick", "checklists.items.manage"],
    VIEWER: ["checklists.items.tick"],
  },
  // Where Standards are used on its things, for a clause's "Used on" (docs/standards-block.md).
  standardsUsedOn: async () => (await import("./standards-used")).standardsUsedOn,
  routes: async () => (await import("./routes")).routes,
  // The Jobs table's Filters dialog (docs/stage-2-projects.md "The Jobs table").
  jobFilters: async () => (await import("./job-filters")).jobFilters,
  on: {
    // An issued report's items go on the job's list as "Report: <Title>" (docs/reports-block.md "The Checklist").
    "reports.issued": async (payload, meta) => {
      await (await import("./service")).addFromReport(payload as Parameters<Awaited<typeof import("./service")>["addFromReport"]>[0], meta);
    },
  },
  // Finish job's warning: items not ticked yet (docs/stage-2-projects.md "Finishing with things left").
  jobLeftovers: async () => (await import("./service")).leftovers,
  // What it holds for a job, so only an empty job can be deleted.
  inUse: async () => (await import("./purge")).inUse,
  // Rows only (no files): they go with a deleted job or business.
  cleanup: async () => {
    const purge = await import("./purge");
    return { purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject };
  },
});
