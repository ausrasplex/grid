// HTTP routes, mounted at /api/home. Everyone edits only their own Home.
import type { Routes } from "@grid/core";
import * as service from "./service";
import { homeLayoutSchema } from "./validation";

export const routes: Routes = {
  "GET /layout": { handler: (ctx) => service.homeLayout(ctx) },
  "PUT /layout": { handler: (ctx, request) => service.saveHomeLayout(ctx, homeLayoutSchema.parse(request.body)) },
  "POST /layout/reset": { handler: (ctx) => service.resetHomeLayout(ctx) },
  "GET /widgets": { handler: (ctx) => service.homeWidgetChoices(ctx) },
};
