// The files link, for people who aren't signed in (docs/invoices-block.md
// §3d). Mounted at /api/public/invoices; the page is /i/<token>.
// files-link.ts checks the token (and this browser's code) on every request,
// and only this invoice's PDF and attachments can be reached.

import "server-only";
import type { PublicRequest, PublicRoutes } from "@grid/core";
import { attachmentResponse, checkCode, invoicePdfResponse, logoResponse, sendCode, zipResponse } from "./files-link";
import { checkCodeSchema, sendCodeSchema } from "./validation";

const MODES = ["thumb", "view", "download"] as const;
const caller = (request: PublicRequest) => ({ ip: request.ip || null, userAgent: request.userAgent || null });

export const publicRoutes: PublicRoutes = {
  // Before the code: Send me a code, and the code box.
  "POST /i/:token/code": { handler: async (request) => sendCode(request.params.token!, sendCodeSchema.parse(request.body).to, caller(request)) },
  "POST /i/:token/open": { handler: async (request) => checkCode(request.params.token!, checkCodeSchema.parse(request.body), caller(request)) },
  "GET /i/:token/logo": { handler: async (request) => logoResponse(request.params.token!) },
  // Once this browser has typed a code in.
  "GET /i/:token/pdf": { handler: async (request) => invoicePdfResponse(request.params.token!, request.cookie, caller(request)) },
  "GET /i/:token/all": { handler: async (request) => zipResponse(request.params.token!, request.cookie, caller(request)) },
  "GET /i/:token/file/:attachmentId": {
    handler: async (request) => {
      const asked = request.query.get("v");
      const mode = MODES.find((entry) => entry === asked) ?? "view";
      return attachmentResponse(request.params.token!, request.params.attachmentId!, mode, request.cookie, caller(request));
    },
  },
};
