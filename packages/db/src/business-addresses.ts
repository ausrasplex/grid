// Businesses' own web addresses (docs/business-email.md "Web addresses"),
// read from the database. The list is small and asked for on every sign-in
// and page, so it's kept for 30 seconds; a change on this server clears it
// straight away (forgetBusinessAddresses), and other containers catch up
// within the 30 seconds.

import { db } from "./client";
import { addressOrigin, appUrl } from "./links";

const KEEP_MS = 30_000;

interface Kept {
  at: number;
  /** Checked hostname → business id. */
  byHost: Map<string, string>;
}

let kept: Kept | null = null;
let loading: Promise<Kept> | null = null;

async function load(): Promise<Kept> {
  const rows = await db.companyDomain.findMany({
    where: { verifiedAt: { not: null } },
    select: { hostname: true, companyId: true },
  });
  // Deleted businesses' addresses stop working too.
  const deleted = new Set(
    (await db.company.findMany({ where: { id: { in: rows.map((row) => row.companyId) }, deletedAt: { not: null } }, select: { id: true } })).map((company) => company.id),
  );
  return { at: Date.now(), byHost: new Map(rows.filter((row) => !deleted.has(row.companyId)).map((row) => [row.hostname, row.companyId])) };
}

/** Every checked business address: hostname → business id. */
export async function businessAddresses(): Promise<ReadonlyMap<string, string>> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.byHost;
  loading ??= load().finally(() => (loading = null));
  kept = await loading;
  return kept.byHost;
}

/** Call after an address is added, checked or removed on this server. */
export function forgetBusinessAddresses(): void {
  kept = null;
}

/** The business whose own address this host is, or null (the server's address, or one Grid doesn't know). */
export async function businessAtHost(host: string): Promise<string | null> {
  if (!host) return null;
  return (await businessAddresses()).get(host.toLowerCase()) ?? null;
}

/** A business's own checked address ("https://app.sparkyco.com.au"), or null when it hasn't got one. */
export async function businessAddress(companyId: string): Promise<string | null> {
  for (const [hostname, owner] of await businessAddresses()) if (owner === companyId) return addressOrigin(hostname);
  return null;
}

/**
 * A link to a page of the app for a business's team: on the business's own
 * address when it has one, else the server's. E.g. "Open the quote".
 */
export async function appUrlFor(companyId: string, path: string): Promise<string> {
  const own = await businessAddress(companyId);
  return own ? `${own}${path}` : appUrl(path);
}
