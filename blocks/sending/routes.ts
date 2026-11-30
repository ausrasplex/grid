// /api/sending/… (docs/business-email.md part 2)
import type { Routes } from "@grid/core";
import * as service from "./service";
import { getEmailTracking, setEmailTracking } from "./tracking";
import { businessEmailSchema, emailTrackingSchema, testEmailSchema } from "./validation";

export const routes: Routes = {
  "GET /email": { permission: "sending.email.manage", handler: (ctx) => service.getBusinessEmail(ctx) },
  "PUT /email": { permission: "sending.email.manage", handler: (ctx, request) => service.saveBusinessEmail(ctx, businessEmailSchema.parse(request.body)) },
  // The privacy switch for email tracking (docs/business-email.md "Email tracking").
  "GET /tracking": { permission: "sending.email.manage", handler: (ctx) => getEmailTracking(ctx) },
  "PUT /tracking": { permission: "sending.email.manage", handler: (ctx, request) => setEmailTracking(ctx, emailTrackingSchema.parse(request.body).on) },
  "POST /email/test": { permission: "sending.email.manage", handler: (ctx, request) => service.sendTestEmail(ctx, testEmailSchema.parse(request.body).to) },
};
