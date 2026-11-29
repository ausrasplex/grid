// HTTP routes, mounted at /api/home. Edit mode adds saving next.
import type { Routes } from "@grid/core";
import * as service from "./service";

export const routes: Routes = {
  "GET /layout": { handler: (ctx) => service.homeLayout(ctx) },
};
