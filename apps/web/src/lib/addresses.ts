// Which business a request's web address belongs to, and who may sign in
// there (docs/business-email.md "Web addresses").
//
// On the server's own address (BETTER_AUTH_URL) anyone with a Grid account
// signs in and switches between their businesses. On a business's own
// checked address (app.sparkyco.com.au), only that business's team signs in
// (people who are in it, or invited to it), and only that business opens.
// The same person can be in two businesses and sign in at both addresses
// with the same email and password; each address keeps its own sign-in.

import "server-only";
import { headers } from "next/headers";
import { businessAtHost, db, hostOf } from "@grid/db";

/** The host a request came in on, e.g. "app.sparkyco.com.au". Only the Host header is used, like Better Auth. */
export function requestHost(requestHeaders: Headers | null | undefined): string {
  return hostOf(requestHeaders?.get("host"));
}

/** The business whose own address this request came in on, or null for the server's address. */
export async function addressCompanyId(requestHeaders?: Headers | null): Promise<string | null> {
  return businessAtHost(requestHost(requestHeaders ?? (await headers())));
}

/** In the business, or invited to it (so a join link works there). */
export async function userMayUseAddress(userId: string, companyId: string): Promise<boolean> {
  return (await db.membership.count({ where: { userId, companyId, status: { in: ["ACTIVE", "INVITED"] }, company: { deletedAt: null } } })) > 0;
}

export async function emailMayUseAddress(email: string, companyId: string): Promise<boolean> {
  const user = await db.user.findFirst({ where: { email: email.trim().toLowerCase(), deletedAt: null }, select: { id: true } });
  return !!user && (await userMayUseAddress(user.id, companyId));
}

/** What someone outside the business is told when they try to sign in on its address. */
export async function notOnTeamMessage(companyId: string): Promise<string> {
  const company = await db.company.findUnique({ where: { id: companyId }, select: { name: true } });
  const name = company?.name ?? "this business";
  return `This address is only for ${name}'s team, and that email isn't on it. Sign in at your own business's Grid address, or ask ${name} to invite you.`;
}

/**
 * The business's name and logo for the sign-in screen on its own address.
 * The logo is its business picture (Settings › Business details, made from the
 * Branding logo until one is uploaded), served to people not yet signed in by
 * `/api/pictures/address/<file>.jpg` (see addressLogoKey).
 */
export async function addressBusiness(companyId: string): Promise<{ name: string; logoUrl: string | null } | null> {
  const company = await db.company.findFirst({ where: { id: companyId, deletedAt: null }, select: { name: true, logoKey: true } });
  if (!company) return null;
  const file = company.logoKey?.startsWith(`pictures/company/${companyId}/`) ? company.logoKey.split("/").pop() : null;
  return { name: company.name, logoUrl: file ? `/api/pictures/address/${file}` : null };
}

/**
 * The stored key of the logo a signed-out visitor may load: only the current
 * business picture of the business whose own address the request came in on.
 * The business comes from the address, never from the link.
 */
export async function addressLogoKey(requestHeaders: Headers, file: string): Promise<string | null> {
  const companyId = await addressCompanyId(requestHeaders);
  if (!companyId) return null;
  const key = `pictures/company/${companyId}/${file}`;
  const company = await db.company.findFirst({ where: { id: companyId, logoKey: key, deletedAt: null }, select: { id: true } });
  return company ? key : null;
}
