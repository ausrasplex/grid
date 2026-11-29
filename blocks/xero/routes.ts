// HTTP routes, mounted at /api/xero. Connect and the callback are pages the
// browser goes to (they send it on to Xero and back to Settings › Xero).
import type { Routes } from "@grid/core";
import * as svc from "./service";
import { settingsSchema } from "./validation";

export const routes: Routes = {
  "GET /settings": { permission: "xero.manage", handler: (ctx) => svc.getSettings(ctx) },
  "PUT /settings": { permission: "xero.manage", handler: (ctx, request) => svc.saveSettings(ctx, settingsSchema.parse(request.body)) },
  "GET /options": { permission: "xero.manage", handler: (ctx) => svc.xeroOptions(ctx) },
  "GET /connect": { permission: "xero.manage", handler: (ctx) => svc.startConnect(ctx) },
  "GET /callback": { permission: "xero.manage", handler: (ctx, request) => svc.finishConnect(ctx, request.query) },
  "POST /disconnect": { permission: "xero.manage", handler: (ctx) => svc.disconnect(ctx) },
  "POST /check": { permission: "xero.manage", handler: (ctx) => svc.checkNow(ctx) },
};
