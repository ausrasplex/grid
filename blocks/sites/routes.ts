// HTTP routes, mounted at /api/sites.
import type { Routes } from "@grid/core";
import * as svc from "./service";
import {
  addBuildingSchema,
  addLevelsSchema,
  createSiteSchema,
  listSitesQuery,
  levelsUseSchema,
  moveLevelSchema,
  renameSchema,
  siteNoteOrderSchema,
  siteNoteSchema,
  updateLevelSchema,
  updateSiteSchema,
} from "./validation";

const removing = () => import("./removing");

export const routes: Routes = {
  "GET /": {
    permission: "sites.view",
    handler: (ctx, request) => svc.listSites(ctx, listSitesQuery.parse(Object.fromEntries(request.query))),
  },
  // The Sites list page: every site matching ?q= (all tabs) with its Filters dialog's groups.
  "GET /list": {
    permission: "sites.view",
    handler: async (ctx, request) => (await import("./list-page")).sitesPage(ctx, { q: request.query.get("q")?.slice(0, 200) || undefined }),
  },
  "POST /": { permission: "sites.create", handler: (ctx, request) => svc.createManagedSite(ctx, createSiteSchema.parse(request.body)) },
  "GET /:siteId": { permission: "sites.view", handler: (ctx, request) => svc.getSite(ctx, request.params.siteId!) },
  "PATCH /:siteId": {
    permission: "sites.structure.edit", // and the site must be yours (checked in the service)
    handler: (ctx, request) => svc.updateSite(ctx, request.params.siteId!, updateSiteSchema.parse(request.body)),
  },

  // Site notes (titled: "Security office", "Lockbox"…). Each call returns the site's notes.
  // Recently deleted (deleting.ts): only when nothing uses it, Owners only.
  "DELETE /:siteId": { permission: "sites.delete", handler: async (ctx, request) => (await import("./deleting")).deleteSite(ctx, request.params.siteId!) },
  "POST /:siteId/restore": { permission: "sites.delete", handler: async (ctx, request) => (await import("./deleting")).restoreSite(ctx, request.params.siteId!) },
  "GET /:siteId/notes": { permission: "sites.view", handler: (ctx, request) => svc.siteNotes(ctx, request.params.siteId!) },
  "POST /:siteId/notes": { permission: "sites.notes.edit", handler: (ctx, request) => svc.addSiteNote(ctx, request.params.siteId!, siteNoteSchema.parse(request.body)) },
  "PUT /:siteId/notes/order": {
    permission: "sites.notes.edit",
    handler: (ctx, request) => svc.orderSiteNotes(ctx, request.params.siteId!, siteNoteOrderSchema.parse(request.body).ids),
  },
  // "Basement 2" → "Parking 2" (P2) for every basement in the building.
  // "Used for" on several floors at once (Car park on Ground to Level 3).
  "POST /buildings/:buildingId/levels/use": {
    permission: "sites.structure.edit",
    handler: (ctx, request) => svc.setLevelsUse(ctx, request.params.buildingId!, levelsUseSchema.parse(request.body)),
  },
  "POST /buildings/:buildingId/parking": { permission: "sites.structure.edit", handler: (ctx, request) => svc.basementsToParking(ctx, request.params.buildingId!) },
  // Archiving and deleting buildings and levels (docs/stage-2-projects.md): check first, then Archive, or Delete one never used.
  "GET /buildings/:buildingId/check": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).checkPlace(ctx, "building", request.params.buildingId!) },
  "POST /buildings/:buildingId/archive": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).archivePlace(ctx, "building", request.params.buildingId!) },
  "POST /buildings/:buildingId/restore": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).restorePlace(ctx, "building", request.params.buildingId!) },
  "DELETE /buildings/:buildingId": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).deletePlace(ctx, "building", request.params.buildingId!) },
  "POST /buildings/:buildingId/put-back": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).putBackPlace(ctx, "building", request.params.buildingId!) },
  "GET /levels/:levelId/check": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).checkPlace(ctx, "level", request.params.levelId!) },
  "POST /levels/:levelId/archive": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).archivePlace(ctx, "level", request.params.levelId!) },
  "POST /levels/:levelId/restore": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).restorePlace(ctx, "level", request.params.levelId!) },
  "DELETE /levels/:levelId": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).deletePlace(ctx, "level", request.params.levelId!) },
  "POST /levels/:levelId/put-back": { permission: "sites.structure.remove", handler: async (ctx, request) => (await removing()).putBackPlace(ctx, "level", request.params.levelId!) },
  "PATCH /notes/:noteId": { permission: "sites.notes.edit", handler: (ctx, request) => svc.updateSiteNote(ctx, request.params.noteId!, siteNoteSchema.parse(request.body)) },
  "DELETE /notes/:noteId": { permission: "sites.notes.edit", handler: (ctx, request) => svc.deleteSiteNote(ctx, request.params.noteId!) },
  "GET /:siteId/code": { permission: "sites.view", handler: (ctx, request) => svc.siteRouteCode(ctx, request.params.siteId!) },
  "POST /:siteId/buildings": {
    permission: "sites.structure.edit",
    handler: (ctx, request) => svc.addBuilding(ctx, request.params.siteId!, addBuildingSchema.parse(request.body)),
  },
  "PATCH /buildings/:buildingId": {
    permission: "sites.structure.edit",
    handler: (ctx, request) => svc.renameBuilding(ctx, request.params.buildingId!, renameSchema.parse(request.body).name),
  },
  "POST /buildings/:buildingId/convert": {
    permission: "sites.structure.edit",
    handler: (ctx, request) => svc.convertToMultiLevel(ctx, request.params.buildingId!),
  },
  "POST /buildings/:buildingId/levels": {
    permission: "sites.structure.edit",
    handler: (ctx, request) => svc.addLevels(ctx, request.params.buildingId!, addLevelsSchema.parse(request.body)),
  },
  "PATCH /levels/:levelId": {
    permission: "sites.structure.edit",
    handler: (ctx, request) => svc.updateLevel(ctx, request.params.levelId!, updateLevelSchema.parse(request.body)),
  },
  "POST /levels/:levelId/move": {
    permission: "sites.structure.edit",
    handler: (ctx, request) => svc.moveLevel(ctx, request.params.levelId!, moveLevelSchema.parse(request.body).direction),
  },
};
