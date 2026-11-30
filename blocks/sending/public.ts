// /api/public/sending/… for people without Grid (docs/business-email.md
// "Email tracking"): the invisible picture and the links in tracked client
// emails. The token in the address is all they carry.
import type { PublicRoutes } from "@grid/core";
import { linkOpened, pictureOpened } from "./tracking";

export const publicRoutes: PublicRoutes = {
  "GET /o/:token": { handler: (request) => pictureOpened(request) },
  "GET /l/:token/:index": { handler: (request) => linkOpened(request) },
};
