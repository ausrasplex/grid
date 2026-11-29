// Wallet links, for people who aren't signed in. Mounted at
// /api/public/credentials; the page is /w/<token>. share.ts checks the
// token (and the PIN, if the link has one) on every request, and only the
// link's card photos can be reached.

import type { PublicRoutes } from "@grid/core";
import { sharedPhoto, unlockShare } from "./share";
import { unlockSchema } from "./validation";

const MODES = ["thumb", "view", "download"] as const;

export const publicRoutes: PublicRoutes = {
  "GET /w/:token/photo/:fileId": {
    handler: async (request) => {
      const asked = request.query.get("v");
      const mode = MODES.find((entry) => entry === asked) ?? "view";
      return sharedPhoto(request.params.token!, request.params.fileId!, mode, request.cookie);
    },
  },
  // The PIN box on a link that has one.
  "POST /w/:token/unlock": { handler: async (request) => unlockShare(request.params.token!, unlockSchema.parse(request.body).pin) },
};
