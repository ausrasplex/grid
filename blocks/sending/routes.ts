// /api/sending/… (docs/business-email.md part 2)
import type { Routes } from "@grid/core";
import * as service from "./service";
import { businessEmailSchema, testEmailSchema } from "./validation";

export const routes: Routes = {
  "GET /email": { permission: "sending.email.manage", handler: (ctx) => service.getBusinessEmail(ctx) },
  "PUT /email": { permission: "sending.email.manage", handler: (ctx, request) => service.saveBusinessEmail(ctx, businessEmailSchema.parse(request.body)) },
  "POST /email/test": { permission: "sending.email.manage", handler: (ctx, request) => service.sendTestEmail(ctx, testEmailSchema.parse(request.body).to) },
};
