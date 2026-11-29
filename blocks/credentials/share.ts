// Wallet links (docs/roadmap.md "Wallet links"): a private link (/w/<token>)
// to some of a person's own tickets and licences, for someone without Grid
// (a builder checking tickets before an induction). Nobody signs in to open
// it: the token is the only key.
//
// A link always shows each chosen ticket as it is now (renew a licence and
// the link shows the new card), expired ones marked Expired. It stops
// working when it runs out, when it's turned off, or when the person's
// account is deleted. A ticket deleted from the Wallet drops off the link.
// The card photos can only be downloaded if the link allows it.
//
// Like the tickets, links belong to the person (ctx.userId), not a business.
// The token is stored hashed (to find it) and encrypted (so the link can be
// shown and copied again later), like plan and handover links.

import { createHash, randomBytes } from "node:crypto";
import { badRequest, notFound, type RequestContext } from "@grid/core";
import { audit, db, decryptSecret, encryptSecret, openStoredFile } from "@grid/db";
import { shareEndsAt } from "./share-dates";
import { ticketStatus, ticketTypeName, todayHere, type TicketStatus } from "./types";
import type { ShareInput } from "./validation";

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
    expiresAt: row.expiresAt,
    state: row.revokedAt ? "off" : row.expiresAt.getTime() <= now ? "ended" : "on",
    createdAt: row.createdAt,
    lastOpenedAt: row.lastOpenedAt,
    openCount: row.openCount,
    openings: row.views.map((view) => view.openedAt),
  }));
}

export async function createShare(ctx: RequestContext, input: ShareInput): Promise<{ id: string; link: string }> {
  const chosenIds = [...new Set(input.credentialIds)];
  const tickets = await db.credential.findMany({ where: { id: { in: chosenIds }, userId: ctx.userId, deletedAt: null }, select: { id: true, type: true, name: true } });
  if (tickets.length !== chosenIds.length) throw badRequest("One of those tickets isn't in your Wallet any more");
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
      },
    });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      entityType: "WalletShare",
      entityId: share.id,
      action: "created",
      diff: { name: input.name, tickets: tickets.map(ticketTitle), download: input.allowDownload, expiresAt },
    });
    return share;
  });
  return { id: share.id, link: shareLink(token) };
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
  /** Whose Wallet it is. */
  person: string;
  /** Who it's for. */
  name: string;
  allowDownload: boolean;
  expiresAt: Date;
  tickets: SharedTicket[];
}

const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

/** What the link's page shows. Records the visit (the person's view log). */
export async function openSharedWallet(token: string): Promise<SharedWalletView> {
  const { share, person } = await liveShare(token);
  const rows = await sharedTickets(share);
  const openedAt = new Date();
  await db.$transaction([
    db.walletShareView.create({ data: { shareId: share.id, openedAt } }),
    db.walletShare.update({ where: { id: share.id }, data: { lastOpenedAt: openedAt, openCount: { increment: 1 } } }),
  ]);
  const today = todayHere();
  return {
    token,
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
export async function sharedPhoto(token: string, fileId: string, mode: "thumb" | "view" | "download") {
  const { share } = await liveShare(token);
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
