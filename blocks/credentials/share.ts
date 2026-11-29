// Wallet links (docs/roadmap.md "Wallet links"): a private link (/w/<token>)
// to some of a person's own tickets and licences, for someone without Grid
// (a builder checking tickets before an induction). Nobody signs in to open
// it: the token is the only key.
//
// A link always shows each chosen ticket as it is now (renew a licence and
// the link shows the new card), expired ones marked Expired. It stops
// working when it runs out, when it's turned off, or when the person's
// account is deleted. A ticket deleted from the Wallet drops off the link.
// The card photos can only be downloaded if the link allows it. A link can
// have a PIN (share-pin.ts): then nothing on it shows until it's typed in.
//
// Like the tickets, links belong to the person (ctx.userId), not a business.
// The token is stored hashed (to find it) and encrypted (so the link can be
// shown and copied again later), like plan and handover links.

import { createHash, randomBytes } from "node:crypto";
import { badRequest, notFound, type RequestContext } from "@grid/core";
import { audit, db, decryptSecret, encryptSecret, openStoredFile } from "@grid/db";
import { shareEndsAt } from "./share-dates";
import { PIN_REMEMBER_HOURS, afterWrongPin, hashPin, pinMatches, unlockCookieMatches, unlockCookieName, unlockCookieValue } from "./share-pin";
import { ticketStatus, ticketTypeName, todayHere, type TicketStatus } from "./types";
import type { ShareEditInput, ShareInput } from "./validation";

const MOD = "credentials";
const DAY = 86_400_000;
/** Turned-off and run-out links stay in the list this long. */
const KEEP_ENDED_DAYS = 90;
/** Openings shown under each link. */
const VIEWS_SHOWN = 20;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const shareLink = (token: string) => `/w/${token}`;

const ticketTitle = (ticket: { type: string; name: string }) => (ticket.type === "other" ? ticket.name || "Ticket" : ticketTypeName(ticket.type));

// ---------------------------------------------------------------------
// Making and managing links (signed in, your own Wallet)
// ---------------------------------------------------------------------

export interface WalletShareView {
  id: string;
  name: string;
  link: string;
  tickets: { id: string; title: string }[];
  allowDownload: boolean;
  hasPin: boolean;
  expiresAt: Date;
  state: "on" | "ended" | "off";
  createdAt: Date;
  lastOpenedAt: Date | null;
  openCount: number;
  /** The latest openings, newest first. */
  openings: Date[];
}

/** Your links, newest first (ended and turned-off ones too, for 90 days). */
export async function myShares(ctx: RequestContext): Promise<WalletShareView[]> {
  const keepFrom = new Date(Date.now() - KEEP_ENDED_DAYS * DAY);
  const rows = await db.walletShare.findMany({
    where: { userId: ctx.userId, OR: [{ revokedAt: null, expiresAt: { gt: keepFrom } }, { revokedAt: { gt: keepFrom } }] },
    orderBy: { createdAt: "desc" },
    include: { views: { orderBy: { openedAt: "desc" }, take: VIEWS_SHOWN, select: { openedAt: true } } },
    take: 200,
  });
  const ticketIds = [...new Set(rows.flatMap((row) => row.credentialIds as string[]))];
  const tickets = await db.credential.findMany({ where: { id: { in: ticketIds }, userId: ctx.userId, deletedAt: null }, select: { id: true, type: true, name: true } });
  const ticketById = new Map(tickets.map((ticket) => [ticket.id, { id: ticket.id, title: ticketTitle(ticket) }]));
  const now = Date.now();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    link: shareLink(decryptSecret(row.tokenEnc)),
    tickets: (row.credentialIds as string[]).flatMap((id) => (ticketById.has(id) ? [ticketById.get(id)!] : [])),
    allowDownload: row.allowDownload,
    hasPin: !!row.pinHash,
    expiresAt: row.expiresAt,
    state: row.revokedAt ? "off" : row.expiresAt.getTime() <= now ? "ended" : "on",
    createdAt: row.createdAt,
    lastOpenedAt: row.lastOpenedAt,
    openCount: row.openCount,
    openings: row.views.map((view) => view.openedAt),
  }));
}

/** The chosen tickets, checked to be yours and still in your Wallet. */
async function chosenTickets(ctx: RequestContext, credentialIds: string[]) {
  const chosenIds = [...new Set(credentialIds)];
  const tickets = await db.credential.findMany({ where: { id: { in: chosenIds }, userId: ctx.userId, deletedAt: null }, select: { id: true, type: true, name: true } });
  if (tickets.length !== chosenIds.length) throw badRequest("One of those tickets isn't in your Wallet any more");
  return { chosenIds, tickets };
}

export async function createShare(ctx: RequestContext, input: ShareInput): Promise<{ id: string; link: string }> {
  const { chosenIds, tickets } = await chosenTickets(ctx, input.credentialIds);
  const expiresAt = shareEndsAt(input);
  if (expiresAt.getTime() <= Date.now()) throw badRequest("Pick a day from today on");
  const token = randomBytes(32).toString("base64url");
  const share = await db.$transaction(async (tx) => {
    const share = await tx.walletShare.create({
      data: {
        userId: ctx.userId,
        name: input.name,
        tokenHash: hashToken(token),
        tokenEnc: encryptSecret(token),
        credentialIds: chosenIds,
        allowDownload: input.allowDownload,
        expiresAt,
        pinHash: input.pin ? hashPin(input.pin) : null,
      },
    });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      entityType: "WalletShare",
      entityId: share.id,
      action: "created",
      diff: { name: input.name, tickets: tickets.map(ticketTitle), download: input.allowDownload, expiresAt, pin: !!input.pin },
    });
    return share;
  });
  return { id: share.id, link: shareLink(token) };
}

/** Change a working link: who it's for, its tickets, its end, downloads and the PIN. */
export async function updateShare(ctx: RequestContext, id: string, input: ShareEditInput): Promise<{ id: string }> {
  const share = await db.walletShare.findFirst({ where: { id, userId: ctx.userId } });
  if (!share) throw notFound("Link not found");
  if (share.revokedAt || share.expiresAt.getTime() <= Date.now()) throw badRequest("This link has ended. Make a new one instead.");
  const { chosenIds, tickets } = await chosenTickets(ctx, input.credentialIds);
  const expiresAt = input.days || input.endsOn ? shareEndsAt(input) : share.expiresAt;
  if (expiresAt.getTime() <= Date.now()) throw badRequest("Pick a day from today on");
  // Left out keeps the PIN; null takes it off; numbers set a new one (everyone types it again).
  const pinChange = input.pin === undefined ? {} : { pinHash: input.pin ? hashPin(input.pin) : null, failedPinCount: 0, pinLockedUntil: null };
  await db.$transaction(async (tx) => {
    await tx.walletShare.update({ where: { id }, data: { name: input.name, credentialIds: chosenIds, allowDownload: input.allowDownload, expiresAt, ...pinChange } });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      entityType: "WalletShare",
      entityId: id,
      action: "updated",
      diff: {
        name: input.name,
        tickets: tickets.map(ticketTitle),
        download: { from: share.allowDownload, to: input.allowDownload },
        expiresAt: { from: share.expiresAt, to: expiresAt },
        ...(input.pin === undefined ? {} : { pin: input.pin ? (share.pinHash ? "changed" : "added") : "removed" }),
      },
    });
  });
  return { id };
}

/** Clear ended links: ended and turned-off links go for good, with their view logs. */
export async function clearEndedShares(ctx: RequestContext): Promise<{ cleared: number }> {
  const ended = await db.walletShare.findMany({
    where: { userId: ctx.userId, OR: [{ revokedAt: { not: null } }, { expiresAt: { lte: new Date() } }] },
    select: { id: true, name: true },
  });
  if (!ended.length) return { cleared: 0 };
  await db.$transaction(async (tx) => {
    await tx.walletShare.deleteMany({ where: { id: { in: ended.map((share) => share.id) }, userId: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, entityType: "WalletShare", entityId: ctx.userId, action: "cleared_ended", diff: { links: ended.map((share) => share.name) } });
  });
  return { cleared: ended.length };
}

/** Turn a link off for good (make a new one to share again). */
export async function revokeShare(ctx: RequestContext, id: string) {
  const share = await db.walletShare.findFirst({ where: { id, userId: ctx.userId } });
  if (!share) throw notFound("Link not found");
  if (share.revokedAt) return { id, revoked: true };
  await db.$transaction(async (tx) => {
    await tx.walletShare.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, entityType: "WalletShare", entityId: id, action: "turned_off", diff: { name: share.name } });
  });
  return { id, revoked: true };
}

// ---------------------------------------------------------------------
// The link itself (nobody signed in)
// ---------------------------------------------------------------------

/** The share behind a token, if it still works. Anything wrong is the same 404. */
async function liveShare(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) throw notFound();
  const share = await db.walletShare.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!share || share.revokedAt || share.expiresAt.getTime() <= Date.now()) throw notFound();
  const person = await db.user.findUnique({ where: { id: share.userId }, select: { name: true, deletedAt: true } });
  if (!person || person.deletedAt) throw notFound();
  return { share, person };
}

/** The link's tickets as they are now, in the order chosen. */
async function sharedTickets(share: { userId: string; credentialIds: unknown }) {
  const chosenIds = share.credentialIds as string[];
  const rows = await db.credential.findMany({ where: { id: { in: chosenIds }, userId: share.userId, deletedAt: null } });
  const order = new Map(chosenIds.map((id, index) => [id, index]));
  return rows.sort((first, second) => order.get(first.id)! - order.get(second.id)!);
}

export interface SharedTicket {
  id: string;
  title: string;
  /** Extra words ("A-grade"), not for "Other" (it's the title). */
  details: string | null;
  number: string | null;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: TicketStatus;
  daysLeft: number | null;
  photos: { fileId: string; side: "front" | "back" }[];
}

export interface SharedWalletView {
  token: string;
  locked: false;
  /** Whose Wallet it is. */
  person: string;
  /** Who it's for. */
  name: string;
  allowDownload: boolean;
  expiresAt: Date;
  tickets: SharedTicket[];
}

const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

/** Whether this browser has typed the link's PIN in (or the link has none). */
function isUnlocked(token: string, share: { tokenHash: string; pinHash: string | null }, cookie: (name: string) => string | undefined) {
  return !share.pinHash || unlockCookieMatches(token, share.pinHash, cookie(unlockCookieName(share.tokenHash)));
}

/** The link's page before the PIN is typed in: nothing about the tickets, not even whose they are. */
export interface LockedWalletView {
  token: string;
  locked: true;
  /** Too many wrong tries: when it can be tried again. */
  lockedUntil: Date | null;
}

/**
 * What the link's page shows, or the PIN box if it has a PIN that this
 * browser hasn't typed in yet. Records the visit (the person's view log)
 * only once the tickets show.
 */
export async function openSharedWallet(token: string, cookie: (name: string) => string | undefined): Promise<SharedWalletView | LockedWalletView> {
  const { share, person } = await liveShare(token);
  if (!isUnlocked(token, share, cookie)) {
    return { token, locked: true, lockedUntil: share.pinLockedUntil && share.pinLockedUntil.getTime() > Date.now() ? share.pinLockedUntil : null };
  }
  const rows = await sharedTickets(share);
  const openedAt = new Date();
  await db.$transaction([
    db.walletShareView.create({ data: { shareId: share.id, openedAt } }),
    db.walletShare.update({ where: { id: share.id }, data: { lastOpenedAt: openedAt, openCount: { increment: 1 } } }),
  ]);
  const today = todayHere();
  return {
    token,
    locked: false,
    person: person.name,
    name: share.name,
    allowDownload: share.allowDownload,
    expiresAt: share.expiresAt,
    tickets: rows.map((row) => {
      let number: string | null = null;
      try {
        number = row.numberEnc ? decryptSecret(row.numberEnc) : null;
      } catch {
        number = null;
      }
      const expiresOn = day(row.expiresOn);
      return {
        id: row.id,
        title: ticketTitle(row),
        details: row.type !== "other" && row.name ? row.name : null,
        number,
        issuer: row.issuer,
        issuedOn: day(row.issuedOn),
        expiresOn,
        ...ticketStatus(expiresOn, today),
        // Notes stay private: they're the person's own.
        photos: [
          ...(row.frontFileId ? [{ fileId: row.frontFileId, side: "front" as const }] : []),
          ...(row.backFileId ? [{ fileId: row.backFileId, side: "back" as const }] : []),
        ],
      };
    }),
  };
}

const safeFileName = (words: string) => words.replace(/[^\w .-]+/g, "").trim() || "card";

/**
 * A card photo on the link. "view" is the screen-sized copy, shown in the
 * page; "download" is the original as a file, only if the link allows it.
 */
export async function sharedPhoto(token: string, fileId: string, mode: "thumb" | "view" | "download", cookie: (name: string) => string | undefined) {
  const { share } = await liveShare(token);
  if (!isUnlocked(token, share, cookie)) throw notFound();
  if (mode === "download" && !share.allowDownload) throw notFound();
  const ticket = (await sharedTickets(share)).find((row) => row.frontFileId === fileId || row.backFileId === fileId);
  if (!ticket) throw notFound();
  const file = await db.storedFile.findFirst({ where: { id: fileId, purgedAt: null, deletedAt: null } });
  if (!file) throw notFound();
  const variant = mode === "download" ? "original" : mode === "thumb" ? "thumb" : "display";
  const { stream, size, mime } = await openStoredFile(file, variant).catch(() => {
    throw notFound();
  });
  const side = ticket.frontFileId === fileId ? "front" : "back";
  const extension = (file.originalName?.match(/\.\w+$/)?.[0] ?? (mime === "image/png" ? ".png" : ".jpg")).toLowerCase();
  const name = `${safeFileName(ticketTitle(ticket))} ${side}${extension}`;
  const { Readable } = await import("node:stream");
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "content-type": mime,
      "content-length": String(size),
      // Not kept by the browser: a turned-off link stops showing the photos too.
      "cache-control": "private, no-store",
      "content-disposition": `${mode === "download" ? "attachment" : "inline"}; filename="${name}"`,
    },
  });
}

/**
 * The PIN box: the right PIN sets a cookie so this browser can see the link
 * (for 12 hours, never past the link's end). 5 wrong tries lock the link
 * for 15 minutes, for everyone.
 */
export async function unlockShare(token: string, pin: string): Promise<Response> {
  const { share } = await liveShare(token);
  if (!share.pinHash) return Response.json({ unlocked: true });
  const now = Date.now();
  if (share.pinLockedUntil && share.pinLockedUntil.getTime() > now) {
    const minutes = Math.ceil((share.pinLockedUntil.getTime() - now) / 60_000);
    throw badRequest(`Too many wrong tries. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }
  if (!pinMatches(pin, share.pinHash)) {
    // Counted in the database row, so a second tab or phone can't get extra tries.
    const fresh = await db.walletShare.update({ where: { id: share.id }, data: { failedPinCount: { increment: 1 } }, select: { failedPinCount: true } });
    const next = afterWrongPin(fresh.failedPinCount - 1, now);
    await db.walletShare.update({ where: { id: share.id }, data: next });
    throw badRequest(next.pinLockedUntil ? "That's not the PIN. Too many wrong tries: try again in 15 minutes." : "That's not the PIN.");
  }
  if (share.failedPinCount || share.pinLockedUntil) await db.walletShare.update({ where: { id: share.id }, data: { failedPinCount: 0, pinLockedUntil: null } });
  const seconds = Math.max(1, Math.floor(Math.min(PIN_REMEMBER_HOURS * 3_600_000, share.expiresAt.getTime() - now) / 1000));
  // Path "/" so the page (/w/…) and its photos (/api/public/credentials/w/…) both get it.
  const cookie = `${unlockCookieName(share.tokenHash)}=${unlockCookieValue(token, share.pinHash)}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax`;
  return Response.json({ unlocked: true }, { headers: { "set-cookie": cookie, "cache-control": "no-store" } });
}
