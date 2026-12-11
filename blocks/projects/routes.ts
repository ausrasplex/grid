// HTTP routes, mounted at /api/projects.
import type { Routes } from "@grid/core";
import * as svc from "./service";
import * as storage from "./storage";
import { createProjectSchema, deleteSchema, moveAreaSchema, statusSchema, updateProjectSchema } from "./validation";

export const routes: Routes = {
  "GET /search": {
    permission: "projects.view",
    handler: async (ctx, request) => {
      const typed = request.query.get("q") ?? "";
      const [own, more] = await Promise.all([svc.search(ctx, typed), svc.moreResults(ctx, typed)]);
      return { ...own, more };
    },
  },
  // The Jobs table (/jobs) and a job's Storage section (docs/stage-2-projects.md "Job storage").
  "GET /table": { permission: "projects.view", handler: (ctx) => storage.jobsTable(ctx) },
  "GET /mine": { permission: "projects.view", handler: (ctx) => svc.myActiveJobs(ctx) },
  "GET /address-check": {
    permission: "projects.create",
    handler: (ctx, request) => svc.checkAddress(ctx, request.query.get("address") ?? ""),
  },
  "GET /at/:siteId": {
    permission: "projects.view",
    handler: (ctx, request) =>
      svc.jobsAt(ctx, { siteId: request.params.siteId!, buildingId: request.query.get("building"), levelId: request.query.get("level") }),
  },
  "POST /": { permission: "projects.create", handler: (ctx, request) => svc.createProject(ctx, createProjectSchema.parse(request.body)) },
  "GET /:projectId": { permission: "projects.view", handler: (ctx, request) => svc.getProject(ctx, request.params.projectId!) },
  "PATCH /:projectId": {
    permission: "projects.edit",
    handler: (ctx, request) => svc.updateProject(ctx, request.params.projectId!, updateProjectSchema.parse(request.body)),
  },
  // Moving a job to another floor (move.ts): its places with what's on each, then the move itself.
  "GET /:projectId/places": { permission: "projects.view", handler: async (ctx, request) => (await import("./move")).jobPlaces(ctx, request.params.projectId!) },
  "POST /:projectId/move-area": {
    permission: "projects.edit",
    handler: async (ctx, request) => (await import("./move")).moveJobArea(ctx, request.params.projectId!, moveAreaSchema.parse(request.body)),
  },
  "POST /:projectId/status": {
    permission: "projects.complete",
    handler: (ctx, request) => {
      const { status, tidy } = statusSchema.parse(request.body);
      return svc.setProjectStatus(ctx, request.params.projectId!, status, tidy);
    },
  },
  // What's still open on the job, for Finish job's warning (other Blocks' jobLeftovers hooks).
  "GET /:projectId/leftovers": { permission: "projects.complete", handler: (ctx, request) => svc.jobLeftovers(ctx, request.params.projectId!) },
  "POST /:projectId/archive": { permission: "projects.complete", handler: (ctx, request) => svc.archiveProject(ctx, request.params.projectId!) },
  "POST /:projectId/restore": { permission: "projects.complete", handler: (ctx, request) => svc.restoreProject(ctx, request.params.projectId!) },
  // Deleting a job: empty jobs only, typed confirmation, Recently deleted first (delete.ts).
  "GET /:projectId/delete-check": { permission: "projects.delete", handler: async (ctx, request) => (await import("./delete")).deleteCheck(ctx, request.params.projectId!) },
  "POST /:projectId/delete": {
    permission: "projects.delete",
    handler: async (ctx, request) => (await import("./delete")).deleteProject(ctx, request.params.projectId!, deleteSchema.parse(request.body).confirm),
  },
  "POST /:projectId/undelete": { permission: "projects.delete", handler: async (ctx, request) => (await import("./delete")).undeleteProject(ctx, request.params.projectId!) },
  "GET /:projectId/storage": { permission: "projects.complete", handler: (ctx, request) => storage.jobStorage(ctx, request.params.projectId!) },
  "GET /:projectId/code": { permission: "projects.view", handler: (ctx, request) => svc.projectRouteCode(ctx, request.params.projectId!) },
};
