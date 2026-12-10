import { app, defineBlock } from "@grid/core";

export default defineBlock({
  id: "plans",
  name: "Plans",
  version: "1.0.0",
  description: "Upload a job's drawings (PDFs straight from Procore, Aconex or email), keep every revision, and zoom right in on the tablet.",
  // Templates: Chromium draws the layers for plan PDFs.
  dependsOn: ["projects", "templates"],
  permissions: [
    { key: "plans.view", label: "See plans" },
    { key: "plans.upload", label: "Upload plans and new revisions" },
    { key: "plans.manage", label: "Rename, re-order and delete sheets and revisions", description: "And rename or delete anyone's layers" },
    { key: "plans.layers", label: "Add layers to plan sheets", description: "And rename or delete your own" },
    { key: "plans.share", label: "Share plans by link", description: "Make and turn off private links to a job's sheets for people without Grid" },
  ],
  grants: {
    FOREMAN: ["plans.view", "plans.upload", "plans.manage", "plans.layers", "plans.share"],
    EMPLOYEE: ["plans.view", "plans.layers"],
    VIEWER: ["plans.view"],
  },
  routes: async () => (await import("./routes")).routes,
  // A shared plan link (/s/<token>): its sheets, tiles, drawing and PDF.
  publicRoutes: async () => (await import("./public")).publicRoutes,
  routeTargets: {
    PlanSheet: (id) => `/plans/sheet/${id}`,
  },
  fileAccess: async () => (await import("./service")).canReadPlanFile,
  // What it holds for a job, so only an empty job can be deleted.
  inUse: async () => (await import("./purge")).inUse,
  // Recently deleted running out, and deleting a whole business.
  cleanup: async () => {
    const purge = await import("./purge");
    return {
      purgeDeleted: (await import("./service")).purgeDeleted,
      dropArchivedCopies: (await import("./archive")).dropArchivedCopies,
      companyUsage: purge.companyUsage,
      purgeCompany: purge.purgeCompany, purgeProject: purge.purgeProject,
    };
  },
  levelUsage: async () => (await import("./service")).levelUsage,
  // Moving a job to another floor: what it has there goes too.
  jobAreaMove: async () => (await import("./move")).jobAreaMove,
  jobStorage: async () => (await import("./storage")).jobStorage,
  jobs: async () => ({
    "plans.render": {
      handler: async (data) => (await import("./service")).renderVersion(String(data.versionId), data.again === true),
      // Extreme on a big sheet can take a few minutes.
      expireInSeconds: 30 * 60,
      retryLimit: 1,
    },
    // Settings › Plans & PDFs › Re-render existing (queued by the server setting).
    "plans.rerender": {
      handler: async () => void (await (await import("./service")).rerenderAll()),
      expireInSeconds: 10 * 60,
      retryLimit: 0,
    },
    // Archived jobs (phase 2e): drop the tiles, or draw them all again on restore.
    "plans.archive": { handler: async (data) => (await import("./archive")).dropForJob(String(data.projectId)), expireInSeconds: 30 * 60, retryLimit: 1 },
    "plans.restore": { handler: async (data) => void (await (await import("./archive")).restoreJob(String(data.projectId))), expireInSeconds: 10 * 60, retryLimit: 1 },
    // Tile sizes for sheets drawn before Grid recorded them (the job Storage section).
    "plans.measure": {
      handler: async () => void (await (await import("./storage")).measure()),
      schedule: "30 3 * * *",
      retryLimit: 0,
    },
  }),
  emits: ["plans.uploaded", "plans.layerDeleted"],
  on: {
    "projects.archived": async (payload) => app().jobs.send("plans.archive", { projectId: payload.projectId }),
    "projects.restored": async (payload) => app().jobs.send("plans.restore", { projectId: payload.projectId }),
  },
});
