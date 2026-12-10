// Invite a new Owner (docs/business-email.md "Starting a new business"):
// the server admin sends someone a link to start their own business on this
// server. The server can stay invite-only: the link lets that one person make
// an account (or use the one they have), then takes them to Set up your
// business. It never puts them in anyone else's business.
//
// Links work for 14 days, once. "Make a new link" replaces the old one.
// The link is always on the server's own address, where new businesses are
// set up (a business's own address is only for that business).

import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { badRequest, conflict, forbidden, notFound } from "@grid/core";
import { appUrl, audit, db, decryptSecret, encryptSecret } from "@grid/db";
import { emailConfigured, sendMail } from "./mail";

const INVITE_DAYS = 14;
const MOD = "users";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function newToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, stored: { tokenHash: hashToken(token), tokenEnc: encryptSecret(token), expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) } };
}

/** The full link, on the server's own address: "https://grid.example.com.au/start/<token>". */
export const startLink = (token: string) => appUrl(`/start/${token}`);

function linkOf(tokenEnc: string): string | null {
  try {
    return startLink(decryptSecret(tokenEnc));
  } catch {
    return null;
  }
}

export interface OwnerInviteView {
  id: string;
  email: string;
  name: string;
  /** "waiting" (link works), "used", "expired" or "cancelled". */
  status: "waiting" | "used" | "expired" | "cancelled";
  /** Only while it's waiting. */
  link: string | null;
  expiresAt: Date;
  createdAt: Date;
  usedAt: Date | null;
  emailed?: boolean;
}

type Row = NonNullable<Awaited<ReturnType<typeof db.ownerInvite.findFirst>>>;

function statusOf(row: Row): OwnerInviteView["status"] {
  if (row.cancelledAt) return "cancelled";
  if (row.usedAt) return "used";
  if (row.expiresAt < new Date()) return "expired";
  return "waiting";
}

function view(row: Row): OwnerInviteView {
  const status = statusOf(row);
  return { id: row.id, email: row.email, name: row.name, status, link: status === "waiting" ? linkOf(row.tokenEnc) : null, expiresAt: row.expiresAt, createdAt: row.createdAt, usedAt: row.usedAt };
}

/** The last 30 days of invites, newest first, plus any still waiting. */
export async function listOwnerInvites(): Promise<OwnerInviteView[]> {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await db.ownerInvite.findMany({ where: { OR: [{ createdAt: { gte: since } }, { usedAt: null, cancelledAt: null, expiresAt: { gte: new Date() } }] }, orderBy: { createdAt: "desc" } });
  return rows.map(view);
}

async function emailLink(email: string, name: string, link: string, invitedBy: string): Promise<boolean> {
  if (!(await emailConfigured("server"))) return false;
  try {
    await sendMail(
      {
        to: email,
        subject: "Start your business on Grid",
        text: `${name ? `Hi ${name},\n\n` : ""}${invitedBy} has set you up to start your own business on Grid.\n\nUse this link to make your account and set up your business. It works once and runs out in ${INVITE_DAYS} days.\n\n${link}\n\nIf you weren't expecting this, you can ignore it.`,
      },
      "server",
    );
    return true;
  } catch (error) {
    console.error("[owner-invites] couldn't email the link", error);
    return false;
  }
}

/** Makes the link and emails it when the server's email is set up. The link is shown either way, to send by text. */
export async function createOwnerInvite(adminId: string, input: { email: string; name: string }): Promise<OwnerInviteView> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const { token, stored } = newToken();
  const row = await db.$transaction(async (tx) => {
    // A new invite to the same email replaces one still waiting.
    await tx.ownerInvite.updateMany({ where: { email, usedAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } });
    const created = await tx.ownerInvite.create({ data: { email, name, createdById: adminId, ...stored } });
    await audit(tx, { blockId: MOD, actorId: adminId, entityType: "OwnerInvite", entityId: created.id, action: "invited", diff: { email, name } });
    return created;
  });
  const admin = await db.user.findUnique({ where: { id: adminId }, select: { name: true } });
  const emailed = await emailLink(email, name, startLink(token), admin?.name ?? "The server admin");
  return { ...view(row), emailed };
}

/** A new link for an invite (the old one stops working), emailed again when it can be. */
export async function renewOwnerInvite(adminId: string, id: string): Promise<OwnerInviteView> {
  const row = await db.ownerInvite.findUnique({ where: { id } });
  if (!row || row.usedAt || row.cancelledAt) throw notFound("That invite has been used or cancelled");
  const { token, stored } = newToken();
  const updated = await db.$transaction(async (tx) => {
    const saved = await tx.ownerInvite.update({ where: { id }, data: stored });
    await audit(tx, { blockId: MOD, actorId: adminId, entityType: "OwnerInvite", entityId: id, action: "link_renewed", diff: { email: row.email } });
    return saved;
  });
  const admin = await db.user.findUnique({ where: { id: adminId }, select: { name: true } });
  const emailed = await emailLink(row.email, row.name, startLink(token), admin?.name ?? "The server admin");
  return { ...view(updated), emailed };
}

export async function cancelOwnerInvite(adminId: string, id: string): Promise<OwnerInviteView> {
  const row = await db.ownerInvite.findUnique({ where: { id } });
  if (!row) throw notFound("Invite not found");
  if (row.usedAt) throw conflict("That invite has already been used");
  const updated = await db.$transaction(async (tx) => {
    const saved = await tx.ownerInvite.update({ where: { id }, data: { cancelledAt: row.cancelledAt ?? new Date() } });
    await audit(tx, { blockId: MOD, actorId: adminId, entityType: "OwnerInvite", entityId: id, action: "cancelled", diff: { email: row.email } });
    return saved;
  });
  return view(updated);
}

// ─── Using the link (/start/<token>) ──────────────────────────────────

export interface OwnerInviteByLink {
  id: string;
  email: string;
  name: string;
  invitedBy: string | null;
  /** Grid already knows this email: someone with a password, or in a business. They sign in first. */
  mustSignIn: boolean;
  /** Their user row, when Grid already knows the email. */
  userId: string | null;
}

/** What a start link is for, or null when it's wrong, used, cancelled or out of date. Needs no sign-in. */
export async function ownerInviteByLink(token: string): Promise<OwnerInviteByLink | null> {
  if (!token || token.length > 100) return null;
  const row = await db.ownerInvite.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!row || statusOf(row) !== "waiting") return null;
  const [inviter, user] = await Promise.all([
    db.user.findUnique({ where: { id: row.createdById }, select: { name: true } }),
    db.user.findFirst({ where: { email: row.email, deletedAt: null }, select: { id: true } }),
  ]);
  const hasPassword = user ? (await db.account.count({ where: { userId: user.id, providerId: "credential", password: { not: null } } })) > 0 : false;
  const inBusiness = user ? (await db.membership.count({ where: { userId: user.id, status: "ACTIVE" } })) > 0 : false;
  return { id: row.id, email: row.email, name: row.name, invitedBy: inviter?.name ?? null, mustSignIn: hasPassword || inBusiness, userId: user?.id ?? null };
}

/** Marks the link used by this person. They must be signed in as the invited email. */
export async function useOwnerInvite(userId: string, token: string): Promise<void> {
  const invite = await ownerInviteByLink(token);
  if (!invite) throw notFound("This link has run out or was already used. Ask the server admin for a new one.");
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user || user.email.toLowerCase() !== invite.email) throw forbidden(`This link is for ${invite.email}. Sign in as them to use it.`);
  await db.$transaction(async (tx) => {
    // Only once, even with two taps at the same time.
    const marked = await tx.ownerInvite.updateMany({ where: { id: invite.id, usedAt: null, cancelledAt: null }, data: { usedAt: new Date(), usedByUserId: userId } });
    if (marked.count === 0) throw notFound("This link was already used");
    await audit(tx, { blockId: MOD, actorId: userId, entityType: "OwnerInvite", entityId: invite.id, action: "used", diff: { email: invite.email } });
  });
}

/** Checks a new person's name and password before their account is made. */
export function checkNewAccount(name: string | undefined, password: string | undefined): { name: string; password: string } {
  if (!name?.trim() || !password) throw badRequest("Type your name and choose a password");
  if (password.length < 8) throw badRequest("Passwords need at least 8 characters");
  return { name: name.trim(), password };
}
