// HTTP routes, mounted at /api/home. Everyone edits only their own Home;
// the business's default and switches are Settings › Widgets.
import type { Routes } from "@grid/core";
import * as service from "./service";
import { homeLayoutSchema, widgetSwitchSchema } from "./validation";

export const routes: Routes = {
  "GET /layout": { handler: (ctx) => service.homeLayout(ctx) },
  "PUT /layout": { handler: (ctx, request) => service.saveHomeLayout(ctx, homeLayoutSchema.parse(request.body)) },
  "POST /layout/reset": { handler: (ctx) => service.resetHomeLayout(ctx) },
  "GET /widgets": { handler: (ctx) => service.homeWidgetChoices(ctx) },
  // Settings › Widgets: Owners and Admins.
  "GET /default": { permission: "home.widgets.manage", handler: (ctx) => service.businessDefaultLayout(ctx) },
  "PUT /default": { permission: "home.widgets.manage", handler: (ctx, request) => service.saveBusinessDefault(ctx, homeLayoutSchema.parse(request.body)) },
  "POST /default/reset": { permission: "home.widgets.manage", handler: (ctx) => service.resetBusinessDefault(ctx) },
  "GET /switches": { permission: "home.widgets.manage", handler: (ctx) => service.listWidgetSwitches(ctx) },
  "PUT /switches/:widgetKey": {
    permission: "home.widgets.manage",
    handler: (ctx, request) => service.saveWidgetSwitch(ctx, request.params.widgetKey!, widgetSwitchSchema.parse(request.body ?? {})),
  },
};
