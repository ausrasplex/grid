// Email tracking (docs/business-email.md "Email tracking"): when a client
// opens a quote, invoice, handover link, signing code or signed copy email,
// and when they open a link in it.
//
// Two signs, shown differently on purpose:
// - **Opened**: the invisible picture loaded. Handy, but not proof: Apple
//   Mail loads pictures by itself when the email arrives, Gmail loads them
//   through its own servers, and Outlook often doesn't load them at all.
// - **Link opened**: someone opened a link in it. The surer sign.
//
// The first of each goes in Settings › Activity, with the client's email
// address as who did it; every open is kept on the email itself.

import "server-only";
import { randomBytes } from "node:crypto";
import type { OutgoingMail, PublicRequest } from "@grid/core";
import { audit, db, publicUrl, type Prisma } from "@grid/db";
import { PICTURE, htmlFromText, isRepeat, linksIn, safeLink } from "./tracking-rules";

const MOD = "sending";

/** Open addresses, at /api/public/sending/… */
const pictureAddress = (token: string) => publicUrl(`/api/public/sending/o/${token}`);
const linkAddress = (token: string, index: number) => publicUrl(`/api/public/sending/l/${token}/${index}`);

/**
 * Gets a tracked email ready to send: records it and adds the HTML version
 * with the picture and links through Grid. Call `forget()` if sending fails,
 * so the record never shows an email the client didn't get.
 */
export async function prepareTrackedEmail(companyId: string, mail: OutgoingMail): Promise<{ mail: OutgoingMail; forget: () => Promise<void> }> {
  if (!mail.track) return { mail, forget: async () => undefined };
  const token = randomBytes(18).toString("base64url");
  const links = linksIn(mail.text);
  const row = await db.sentEmail.create({
    data: {
      companyId,
      token,
      blockId: mail.track.blockId,
      recordId: mail.track.recordId,
      projectId: mail.track.projectId ?? null,
      kind: mail.track.kind,
      to: mail.to,
      subject: mail.subject,
      sentById: mail.track.sentById ?? null,
      links: links as Prisma.InputJsonValue,
    },
  });
  const html = htmlFromText(mail.text, { linkAddress: (index) => linkAddress(token, index), pictureAddress: pictureAddress(token) });
  return {
    mail: { ...mail, html },
    forget: async () => {
      await db.sentEmail.deleteMany({ where: { id: row.id } });
    },
  };
}

type How = "OPENED" | "LINK";

/**
 * Records an open (the picture) or a link opened. Returns the email, or null
 * when the token isn't one of Grid's. The same device again within a few
 * minutes isn't counted twice.
 */
async function recordView(token: string, how: How, linkIndex: number | null, request: PublicRequest) {
  const email = await db.sentEmail.findUnique({ where: { token } });
  if (!email) return null;
  const now = { at: new Date(), ip: request.ip === "unknown" ? null : request.ip, userAgent: request.userAgent || null };
  const last = await db.sentEmailView.findFirst({ where: { emailId: email.id, how, linkIndex }, orderBy: { at: "desc" }, select: { at: true, ip: true, userAgent: true } });
  if (isRepeat(last, now)) return email;

  await db.$transaction(async (tx) => {
    await tx.sentEmailView.create({ data: { emailId: email.id, how, linkIndex, ip: now.ip, userAgent: now.userAgent, at: now.at } });
    // Only one request can be first (updateMany on the empty first time).
    const first =
      how === "OPENED"
        ? (await tx.sentEmail.updateMany({ where: { id: email.id, firstOpenedAt: null }, data: { firstOpenedAt: now.at } })).count > 0
        : (await tx.sentEmail.updateMany({ where: { id: email.id, firstLinkAt: null }, data: { firstLinkAt: now.at } })).count > 0;
    await tx.sentEmail.update({
      where: { id: email.id },
      data: how === "OPENED" ? { lastOpenedAt: now.at, openCount: { increment: 1 } } : { lastLinkAt: now.at, linkCount: { increment: 1 } },
    });
    if (first) {
      await audit(tx, {
        blockId: MOD,
        actorId: null,
        companyId: email.companyId,
        projectId: email.projectId,
        entityType: "SentEmail",
        entityId: email.id,
        action: how === "OPENED" ? "opened" : "link_opened",
        // `client` is who did it in Settings › Activity; `title` is what it was.
        diff: {
          title: email.subject,
          client: email.to,
          kind: email.kind,
          about: { block: email.blockId, id: email.recordId },
          sentAt: email.sentAt.toISOString(),
          ...(how === "LINK" ? { link: safeLink((email.links as unknown[])[linkIndex ?? -1]) } : {}),
        },
      });
    }
  });
  return email;
}

/** The invisible picture: always the picture, whether or not the token is known. */
export async function pictureOpened(request: PublicRequest): Promise<Response> {
  await recordView(request.params.token ?? "", "OPENED", null, request).catch((error) => console.error("[sending] couldn't record an email open", error));
  return new Response(PICTURE, {
    headers: {
      "content-type": "image/gif",
      "content-length": String(PICTURE.byteLength),
      // Never kept, so each open asks again.
      "cache-control": "no-store, no-cache, must-revalidate, max-age=0",
      pragma: "no-cache",
    },
  });
}

/** A link in a tracked email: recorded, then on to where it really goes. */
export async function linkOpened(request: PublicRequest): Promise<Response> {
  const index = Number(request.params.index);
  const token = request.params.token ?? "";
  const email = Number.isInteger(index) && index >= 0 ? await db.sentEmail.findUnique({ where: { token }, select: { links: true } }) : null;
  const destination = email ? safeLink((email.links as unknown[])[index]) : null;
  // Only a real link in the email counts as one opened.
  if (destination) await recordView(token, "LINK", index, request).catch((error) => console.error("[sending] couldn't record a link open", error));
  if (!destination) {
    return new Response("<!DOCTYPE html><meta charset=utf-8><title>Link not found</title><p style=\"font-family:sans-serif;padding:24px\">This link doesn't work any more. Ask whoever sent it for a new one.</p>", {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return new Response(null, { status: 302, headers: { location: destination, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

/** One tracked email, as a quote or invoice screen shows it. */
export interface TrackedEmailView {
  id: string;
  kind: string;
  to: string;
  subject: string;
  sentAt: Date;
  sentBy: string | null;
  firstOpenedAt: Date | null;
  lastOpenedAt: Date | null;
  openCount: number;
  firstLinkAt: Date | null;
  lastLinkAt: Date | null;
  linkCount: number;
  /** Each open, newest first (the latest 25). */
  views: { how: How; at: Date; link: string | null; ip: string | null; userAgent: string | null }[];
}

const VIEWS_SHOWN = 25;

/**
 * The tracked emails about a record, newest first. The Block asking has
 * already checked the person can see the record; this only ever reads the
 * business's own emails.
 */
export async function emailTrail(companyId: string, blockId: string, recordIds: string | string[]): Promise<TrackedEmailView[]> {
  const ids = Array.isArray(recordIds) ? recordIds : [recordIds];
  if (!ids.length) return [];
  const rows = await db.sentEmail.findMany({
    where: { companyId, blockId, recordId: { in: ids } },
    orderBy: { sentAt: "desc" },
    include: { views: { orderBy: { at: "desc" }, take: VIEWS_SHOWN } },
  });
  const senders = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.sentById).filter((id): id is string => !!id))] } }, select: { id: true, name: true } });
  const senderName = new Map(senders.map((sender) => [sender.id, sender.name]));
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    to: row.to,
    subject: row.subject,
    sentAt: row.sentAt,
    sentBy: row.sentById ? (senderName.get(row.sentById) ?? null) : null,
    firstOpenedAt: row.firstOpenedAt,
    lastOpenedAt: row.lastOpenedAt,
    openCount: row.openCount,
    firstLinkAt: row.firstLinkAt,
    lastLinkAt: row.lastLinkAt,
    linkCount: row.linkCount,
    views: row.views.map((view) => ({
      how: view.how as How,
      at: view.at,
      link: view.how === "LINK" ? safeLink((row.links as unknown[])[view.linkIndex ?? -1]) : null,
      ip: view.ip,
      userAgent: view.userAgent,
    })),
  }));
}

/** Clean-up: a deleted job's tracked emails (no files). */
export async function purgeProjectEmails(projectId: string, companyId: string): Promise<string[]> {
  await db.sentEmail.deleteMany({ where: { projectId, companyId } });
  return [];
}
