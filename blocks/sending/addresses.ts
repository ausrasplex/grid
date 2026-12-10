// A business's own web address (docs/business-email.md "Web addresses").
//
// The Owner types it (e.g. app.sparkyco.com.au). Grid gives them a TXT
// record to add, and they point the address at this server (the server
// admin adds it to the Cloudflare Tunnel). Check now looks for the TXT
// record and opens the address to make sure it reaches this Grid. Once both
// pass, the team can sign in there, only this business opens there, and
// team links in emails use it.

import "server-only";
import { randomBytes } from "node:crypto";
import { promises as dns } from "node:dns";
import { badRequest, conflict, notFound, requireCompany, type PublicRequest, type RequestContext } from "@grid/core";
import { addressOrigin, appAddress, audit, checkHostname, db, forgetBusinessAddresses, verifyRecordName } from "@grid/db";
import { reachProblem, txtHoldsToken, type AddressStatus } from "./address-rules";

const MOD = "sending";

/** What Settings › Business email › Web address shows. */
export interface BusinessAddressView {
  hostname: string;
  /** "https://app.sparkyco.com.au" */
  address: string;
  status: AddressStatus;
  /** The TXT record to add. */
  recordName: string;
  recordValue: string;
  /** Where the address should point: this server's own address. */
  serverAddress: string;
  verifiedAt: Date | null;
  lastCheckedAt: Date | null;
  lastError: string | null;
}

type Row = NonNullable<Awaited<ReturnType<typeof db.companyDomain.findFirst>>>;

function view(row: Row): BusinessAddressView {
  return {
    hostname: row.hostname,
    address: addressOrigin(row.hostname),
    status: row.verifiedAt ? "in-use" : "waiting",
    recordName: verifyRecordName(row.hostname),
    recordValue: row.verifyToken,
    serverAddress: appAddress(),
    verifiedAt: row.verifiedAt,
    lastCheckedAt: row.lastCheckedAt,
    lastError: row.lastError,
  };
}

const findFor = (companyId: string) => db.companyDomain.findFirst({ where: { companyId }, orderBy: { createdAt: "asc" } });

export async function getBusinessAddress(ctx: RequestContext): Promise<BusinessAddressView | null> {
  const row = await findFor(requireCompany(ctx));
  return row ? view(row) : null;
}

/** Adds (or replaces) the business's address. It isn't used until Check now passes. */
export async function setBusinessAddress(ctx: RequestContext, typed: string): Promise<BusinessAddressView> {
  const companyId = requireCompany(ctx);
  const checked = checkHostname(typed);
  if ("problem" in checked) throw badRequest(checked.problem);
  const { hostname } = checked;
  const taken = await db.companyDomain.findUnique({ where: { hostname } });
  if (taken && taken.companyId !== companyId) throw conflict("Another business on this server already uses that address");
  const before = await findFor(companyId);
  if (before?.hostname === hostname) return view(before);

  const row = await db.$transaction(async (tx) => {
    // One address per business for now: a new one replaces the old.
    if (before) await tx.companyDomain.delete({ where: { id: before.id } });
    const created = await tx.companyDomain.create({ data: { companyId, hostname, verifyToken: `grid-${randomBytes(18).toString("base64url")}`, createdById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "CompanyDomain", entityId: created.id, action: "added", diff: { hostname, replaced: before?.hostname } });
    return created;
  });
  forgetBusinessAddresses();
  return view(row);
}

/** Looks for the TXT record and opens the address. Both passing puts it in use. */
export async function checkBusinessAddress(ctx: RequestContext): Promise<BusinessAddressView> {
  const companyId = requireCompany(ctx);
  const row = await findFor(companyId);
  if (!row) throw notFound("Add the web address first");
  const problem = (await txtProblem(row.hostname, row.verifyToken)) ?? (await reachesThisGrid(row.hostname, row.verifyToken));
  const now = new Date();
  const saved = await db.$transaction(async (tx) => {
    const updated = await tx.companyDomain.update({
      where: { id: row.id },
      // A later failed check doesn't switch off an address that's working (a DNS hiccup would lock everyone out).
      data: problem ? { lastCheckedAt: now, lastError: problem } : { lastCheckedAt: now, lastError: null, verifiedAt: row.verifiedAt ?? now },
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "CompanyDomain", entityId: row.id, action: "checked", diff: { hostname: row.hostname, works: !problem } });
    return updated;
  });
  forgetBusinessAddresses();
  return view(saved);
}

/** Stops using the address: the team signs in at the server's address again. */
export async function removeBusinessAddress(ctx: RequestContext): Promise<null> {
  const companyId = requireCompany(ctx);
  const row = await findFor(companyId);
  if (!row) return null;
  await db.$transaction(async (tx) => {
    await tx.companyDomain.delete({ where: { id: row.id } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "CompanyDomain", entityId: row.id, action: "removed", diff: { hostname: row.hostname } });
  });
  forgetBusinessAddresses();
  return null;
}

async function txtProblem(hostname: string, token: string): Promise<string | null> {
  const name = verifyRecordName(hostname);
  try {
    if (txtHoldsToken(await dns.resolveTxt(name), token)) return null;
    return `The TXT record ${name} is there but doesn't match. Its value should be exactly ${token}`;
  } catch {
    return `Can't find the TXT record ${name} yet. Add it at your domain's DNS, then give it a few minutes.`;
  }
}

/** Opens the address and asks for the token: only this Grid knows it, so an answer proves the address reaches here. */
async function reachesThisGrid(hostname: string, token: string): Promise<string | null> {
  try {
    const response = await fetch(`${addressOrigin(hostname)}/api/public/sending/address/${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    const body = (await response.json().catch(() => null)) as { grid?: boolean } | null;
    if (response.ok && body?.grid) return null;
    return `${hostname} opens, but not this Grid server. Check it points at Grid, not another app.`;
  } catch (error) {
    return reachProblem(hostname, error);
  }
}

/** GET /api/public/sending/address/:token, the reach check's question. Answers yes only for an address waiting or in use here. */
export async function answerAddressCheck(request: PublicRequest): Promise<{ grid: boolean }> {
  const token = request.params.token ?? "";
  return { grid: !!token && !!(await db.companyDomain.findFirst({ where: { verifyToken: token }, select: { id: true } })) };
}

/** Deleting a business takes its address with it. */
export async function purgeCompanyAddresses(companyId: string) {
  await db.companyDomain.deleteMany({ where: { companyId } });
  forgetBusinessAddresses();
}
