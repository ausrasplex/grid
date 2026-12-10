// Who is signed in, and which company they're acting as.
// Sign-in itself is Better Auth (lib/auth.ts); this file is the only
// place the rest of the app asks about it.

import "server-only";
import { cookies, headers } from "next/headers";
import { auth, refreshSignInAddresses } from "./auth";
import { addressCompanyId, userMayUseAddress } from "./addresses";

export const ACTIVE_COMPANY_COOKIE = "active-company";

export async function getSessionUserId(): Promise<string | null> {
  // headers() first: while the app is built there's no request (or database), and it stops here.
  const requestHeaders = await headers();
  await refreshSignInAddresses();
  // Always check the database, so signing a device out (or a password
  // reset) takes effect on its very next request, not after the cookie
  // cache runs out.
  const session = await auth.api.getSession({ headers: requestHeaders, query: { disableCookieCache: true } });
  if (!session) return null;
  // On a business's own address, someone who has left that business (or was
  // removed) counts as signed out there (docs/business-email.md "Web addresses").
  const companyId = await addressCompanyId(requestHeaders);
  if (companyId && !(await userMayUseAddress(session.user.id, companyId))) return null;
  return session.user.id;
}

/** The business whose own address this request came in on, or null on the server's address. */
export async function getAddressCompanyId(): Promise<string | null> {
  return addressCompanyId(await headers());
}

export async function getActiveCompanyId(): Promise<string | null> {
  return (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value ?? null;
}
