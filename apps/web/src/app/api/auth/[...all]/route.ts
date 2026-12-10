// Better Auth's own endpoints: /api/auth/sign-in/email, /api/auth/sign-out, ...
import { toNextJsHandler } from "better-auth/next-js";
import { auth, refreshSignInAddresses } from "@/lib/auth";

const handlers = toNextJsHandler(auth);

// Businesses' own addresses can be added while Grid runs, so the list is
// brought up to date first (docs/business-email.md "Web addresses").
export async function GET(request: Request) {
  await refreshSignInAddresses();
  return handlers.GET(request);
}

export async function POST(request: Request) {
  await refreshSignInAddresses();
  return handlers.POST(request);
}
