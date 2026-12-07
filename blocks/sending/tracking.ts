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
// Every link click goes in Settings › Activity (date, time, IP and device),
// with the client's email address as who did it; for the picture only the
// first open does, as mail apps load it again and again. Every open and
// click is kept on the email itself.
//
// Link checkers (Outlook's Safe Links and the like open links themselves):
// the link opens a tiny page that records the click from the browser, so
// checkers that only fetch the address never count, and clicks that still
// look like a checker are kept but marked with why (`checkerReason()`).
//
// The business's privacy switch (Settings › Business email › Email tracking,
// `CompanyEmail.trackClientEmails`, on unless turned off): off, emails go
// plain and nothing is recorded, not even for emails sent while it was on.

import "server-only";
import { randomBytes } from "node:crypto";
import { requireCompany, type OutgoingMail, type PublicRequest, type RequestContext } from "@grid/core";
import { audit, db, publicUrl, type Prisma } from "@grid/db";
import { reverse } from "node:dns/promises";
import { PICTURE, allLinks, checkerReason, htmlFromText, isRepeat, safeLink, trackHtml } from "./tracking-rules";

const MOD = "sending";

/** Open addresses, at /api/public/sending/… */
const pictureAddress = (token: string) => publicUrl(`/api/public/sending/o/${token}`);
const linkAddress = (token: string, index: number) => publicUrl(`/api/public/sending/l/${token}/${index}`);

/** The business's privacy switch: is email tracking on? (On unless turned off.) */
export async function trackingOn(companyId: string): Promise<boolean> {
  const row = await db.companyEmail.findUnique({ where: { companyId }, select: { trackClientEmails: true } });
  return row?.trackClientEmails ?? true;
}

/** Settings › Business email › Email tracking. */
export async function getEmailTracking(ctx: RequestContext): Promise<{ on: boolean }> {
  return { on: await trackingOn(requireCompany(ctx)) };
}

/** Turns email tracking on or off for the business (recorded in Activity). */
export async function setEmailTracking(ctx: RequestContext, on: boolean): Promise<{ on: boolean }> {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    await tx.companyEmail.upsert({ where: { companyId }, create: { companyId, trackClientEmails: on, updatedById: ctx.userId }, update: { trackClientEmails: on, updatedById: ctx.userId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "EmailTracking", entityId: companyId, action: on ? "switched_on" : "switched_off", diff: { on } });
  });
  return { on };
}

/**
 * Gets a tracked email ready to send: records it and adds the HTML version
 * with the picture and links through Grid. Call `forget()` if sending fails,
 * so the record never shows an email the client didn't get.
 */
export async function prepareTrackedEmail(companyId: string, mail: OutgoingMail): Promise<{ mail: OutgoingMail; forget: () => Promise<void> }> {
  if (!mail.track) return { mail, forget: async () => undefined };
  // Tracking switched off: a plain email, nothing recorded.
  if (!(await trackingOn(companyId))) return { mail: { ...mail, track: undefined }, forget: async () => undefined };
  const token = randomBytes(18).toString("base64url");
  // An email drawn from a template brings its own HTML; its links count too.
  const links = allLinks(mail.text, mail.html);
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
  const addresses = { linkAddress: (index: number) => linkAddress(token, index), pictureAddress: pictureAddress(token) };
  const html = mail.html ? trackHtml(mail.html, links, addresses) : htmlFromText(mail.text, addresses);
  return {
    mail: { ...mail, html },
    forget: async () => {
      await db.sentEmail.deleteMany({ where: { id: row.id } });
    },
  };
}

type How = "OPENED" | "LINK";

/** The address's reverse DNS name, or null (never waits more than a moment). */
async function hostnameOf(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  try {
    const names = await Promise.race([reverse(ip), new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 1500))]);
    return names[0]?.slice(0, 255) ?? null;
  } catch {
    return null;
  }
}

/**
 * Records an open (the picture) or a link click. Returns the email, or null
 * when the token isn't one of Grid's. Every link click is kept and goes in
 * Activity; one that looks like an email system checking the link is marked
 * with why, and doesn't count as Viewed. The picture from the same device
 * again within a few minutes counts once, and only its first load goes in
 * Activity. Nothing is recorded while the business has tracking switched off.
 */
async function recordView(token: string, how: How, linkIndex: number | null, request: PublicRequest) {
  const email = await db.sentEmail.findUnique({ where: { token } });
  if (!email) return null;
  if (!(await trackingOn(email.companyId))) return email;
  const now = { at: new Date(), ip: request.ip === "unknown" ? null : request.ip, userAgent: request.userAgent || null };
  if (how === "OPENED") {
    const last = await db.sentEmailView.findFirst({ where: { emailId: email.id, how }, orderBy: { at: "desc" }, select: { at: true, ip: true, userAgent: true } });
    if (isRepeat(last, now)) return email;
  }

  // A link click: is it the client, or a link checker?
  let hostname: string | null = null;
  let reason: string | null = null;
  if (how === "LINK") {
    hostname = await hostnameOf(now.ip);
    const otherLinks = await db.sentEmailView.findMany({
      where: { emailId: email.id, how: "LINK", linkIndex: { not: linkIndex }, at: { gt: new Date(now.at.getTime() - 5000) } },
      select: { at: true },
    });
    reason = checkerReason({ at: now.at, sentAt: email.sentAt, userAgent: now.userAgent, hostname, otherLinkClicks: otherLinks.map((other) => other.at) });
  }
  const byClient = !reason;

  await db.$transaction(async (tx) => {
    await tx.sentEmailView.create({ data: { emailId: email.id, how, linkIndex, ip: now.ip, userAgent: now.userAgent, hostname, checkerReason: reason, at: now.at } });
    let first = false;
    if (how === "OPENED") {
      // Only one request can be first (updateMany on the empty first time).
      first = (await tx.sentEmail.updateMany({ where: { id: email.id, firstOpenedAt: null }, data: { firstOpenedAt: now.at } })).count > 0;
      await tx.sentEmail.update({ where: { id: email.id }, data: { lastOpenedAt: now.at, openCount: { increment: 1 } } });
    } else if (byClient) {
      first = (await tx.sentEmail.updateMany({ where: { id: email.id, firstLinkAt: null }, data: { firstLinkAt: now.at } })).count > 0;
      await tx.sentEmail.update({ where: { id: email.id }, data: { lastLinkAt: now.at, linkCount: { increment: 1 } } });
    } else {
      await tx.sentEmail.update({ where: { id: email.id }, data: { checkerCount: { increment: 1 } } });
    }
    // Every link click goes in Activity (marked when it's a checker); the picture only the first time.
    if (first || how === "LINK") {
      await audit(tx, {
        blockId: MOD,
        actorId: null,
        companyId: email.companyId,
        projectId: email.projectId,
        entityType: "SentEmail",
        entityId: email.id,
        action: how === "OPENED" ? "opened" : byClient ? "link_opened" : "checked_by_link_checker",
        // `client` is who did it in Settings › Activity; `title` is what it was.
        diff: {
          title: email.subject,
          client: byClient ? email.to : `Link checker (${email.to})`,
          kind: email.kind,
          about: { block: email.blockId, id: email.recordId },
          sentAt: email.sentAt.toISOString(),
          ...(how === "LINK" ? { link: safeLink((email.links as unknown[])[linkIndex ?? -1]), hostname, probablyLinkChecker: reason } : {}),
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

/** Where link number `index` of a tracked email really goes, or null. */
async function destinationOf(token: string, indexText: string | undefined): Promise<string | null> {
  const index = Number(indexText);
  if (!Number.isInteger(index) || index < 0) return null;
  const email = await db.sentEmail.findUnique({ where: { token }, select: { links: true } });
  return email ? safeLink((email.links as unknown[])[index]) : null;
}

const notFoundPage = () =>
  new Response("<!DOCTYPE html><meta charset=utf-8><meta name=viewport content=\"width=device-width,initial-scale=1\"><title>Link not found</title><p style=\"font-family:sans-serif;padding:24px\">This link doesn't work any more. Ask whoever sent it for a new one.</p>", {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });

/**
 * A link in a tracked email. Not recorded here: the page records the click
 * from the browser, then goes straight on. Many link checkers only fetch the
 * address and never run the page, so they never count. Without scripts it
 * still goes on after a moment (unrecorded).
 */
export async function linkPage(request: PublicRequest): Promise<Response> {
  const token = request.params.token ?? "";
  const destination = await destinationOf(token, request.params.index);
  if (!destination) return notFoundPage();
  const target = JSON.stringify(destination).replace(/</g, "\\u003c");
  const record = JSON.stringify(`/api/public/sending/l/${encodeURIComponent(token)}/${Number(request.params.index)}`);
  const escaped = destination.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const html =
    `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">` +
    `<meta http-equiv="refresh" content="3;url=${escaped}"><title>Opening…</title></head>` +
    `<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px;color:#555">` +
    `<p>Opening… <a href="${escaped}">Tap here if nothing happens.</a></p>` +
    `<script>(function(){var go=function(){location.replace(${target})};` +
    `try{if(navigator.sendBeacon&&navigator.sendBeacon(${record})){go();return}}catch(e){}` +
    `try{fetch(${record},{method:"POST",keepalive:true}).then(go,go);setTimeout(go,800)}catch(e){go()}})();</script>` +
    `</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

/** The page's record of a click, from the browser. */
export async function linkClicked(request: PublicRequest): Promise<Response> {
  const token = request.params.token ?? "";
  if (await destinationOf(token, request.params.index)) {
    await recordView(token, "LINK", Number(request.params.index), request).catch((error) => console.error("[sending] couldn't record a link click", error));
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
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
  /** Visits marked as an email system checking the links. */
  checkerCount: number;
  /** Every link click (checkers' too, marked) and the latest 25 opens, newest first. */
  views: { how: How; at: Date; link: string | null; ip: string | null; userAgent: string | null; hostname: string | null; checkerReason: string | null }[];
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
    include: { views: { where: { how: "OPENED" }, orderBy: { at: "desc" }, take: VIEWS_SHOWN } },
  });
  // Every link click, however many (the picture's opens are capped above).
  const clicks = await db.sentEmailView.findMany({ where: { emailId: { in: rows.map((row) => row.id) }, how: "LINK" }, orderBy: { at: "desc" } });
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
    checkerCount: row.checkerCount,
    views: [...clicks.filter((click) => click.emailId === row.id), ...row.views]
      .sort((first, second) => second.at.getTime() - first.at.getTime())
      .map((view) => ({
        how: view.how as How,
        at: view.at,
        link: view.how === "LINK" ? safeLink((row.links as unknown[])[view.linkIndex ?? -1]) : null,
        ip: view.ip,
        userAgent: view.userAgent,
        hostname: view.hostname,
        checkerReason: view.checkerReason,
      })),
  }));
}

/** Clean-up: a deleted job's tracked emails (no files). */
export async function purgeProjectEmails(projectId: string, companyId: string): Promise<string[]> {
  await db.sentEmail.deleteMany({ where: { projectId, companyId } });
  return [];
}
