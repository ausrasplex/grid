// HTTP routes, mounted at /api/credentials. Your own tickets only: no
// business needed, and no permission beyond being signed in.
import type { Routes } from "@grid/core";
import * as svc from "./service";
import * as share from "./share";
import { shareEditSchema, shareSchema, ticketSchema } from "./validation";

export const routes: Routes = {
  "GET /": { requireCompany: false, handler: (ctx) => svc.myTickets(ctx) },
  "POST /": { requireCompany: false, handler: (ctx, request) => svc.addTicket(ctx, ticketSchema.parse(request.body)) },
  "PUT /:id": { requireCompany: false, handler: (ctx, request) => svc.updateTicket(ctx, request.params.id!, ticketSchema.parse(request.body)) },
  "DELETE /:id": { requireCompany: false, handler: (ctx, request) => svc.deleteTicket(ctx, request.params.id!) },
  // Wallet links (/w/<token>): yours only.
  "GET /shares": { requireCompany: false, handler: (ctx) => share.myShares(ctx) },
  "POST /shares": { requireCompany: false, handler: (ctx, request) => share.createShare(ctx, shareSchema.parse(request.body)) },
  "POST /shares/clear-ended": { requireCompany: false, handler: (ctx) => share.clearEndedShares(ctx) },
  "PUT /shares/:id": { requireCompany: false, handler: (ctx, request) => share.updateShare(ctx, request.params.id!, shareEditSchema.parse(request.body)) },
  "DELETE /shares/:id": { requireCompany: false, handler: (ctx, request) => share.revokeShare(ctx, request.params.id!) },
};
