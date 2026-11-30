// /api/public/sending/… for people without Grid (docs/business-email.md
// "Email tracking"): the invisible picture and the links in tracked client
// emails. The token in the address is all they carry.
//   GET  /o/:token          the picture (an open)
//   GET  /l/:token/:index   a link: a tiny page that records the click from
//                           the browser, then goes on to where it really goes
//   POST /l/:token/:index   that page's record of the click
import type { PublicRoutes } from "@grid/core";
import { linkClicked, linkPage, pictureOpened } from "./tracking";

export const publicRoutes: PublicRoutes = {
  "GET /o/:token": { handler: (request) => pictureOpened(request) },
  "GET /l/:token/:index": { handler: (request) => linkPage(request) },
  "POST /l/:token/:index": { handler: (request) => linkClicked(request) },
};
