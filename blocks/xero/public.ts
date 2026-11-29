// Xero's webhooks (docs/invoices-block.md §5), at /api/public/xero/webhook.
// Nobody signs in: Xero's signature over the exact bytes is the only key.

import "server-only";
import type { PublicRoutes } from "@grid/core";
import { webhook } from "./service";

export const publicRoutes: PublicRoutes = {
  "POST /webhook": { maxBytes: 1024 * 1024, handler: async (request) => webhook(request.raw, request.header("x-xero-signature")) },
};
