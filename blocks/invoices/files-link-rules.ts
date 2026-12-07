// The files link's rules (docs/invoices-block.md §3d), with no database
// here so the tests can use them: hiding addresses, who can get a code,
// when a paid invoice's link stops, and the remember-this-device cookie.

import { createHash, timingSafeEqual } from "node:crypto";

const DAY = 86_400_000;

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
export const filesLinkPath = (token: string) => `/i/${token}`;

/** "j•••s@hammondbuilders.com.au": enough to know which inbox, not enough to read it out. */
export function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  if (user.length <= 2) return `${user[0] ?? ""}•••@${domain}`;
  return `${user[0]}•••${user[user.length - 1]}@${domain}`;
}

/** Addresses, cleaned and without repeats (case doesn't count). */
export function addRecipient(list: string[], address: string | null | undefined): string[] {
  const clean = address?.trim();
  if (!clean || !clean.includes("@")) return list;
  return list.some((existing) => existing.toLowerCase() === clean.toLowerCase()) ? list : [...list, clean];
}

/** When a paid invoice's link stops: the last payment's day plus the setting's days. Null: it doesn't. */
export function linkEndsAt(input: { status: string; lastPaidOn: Date | null; daysAfterPaid: number | null }): Date | null {
  if (input.status !== "PAID" || input.daysAfterPaid == null || !input.lastPaidOn) return null;
  return new Date(input.lastPaidOn.getTime() + (input.daysAfterPaid + 1) * DAY);
}

/** The cookie that says a phone or computer has typed the code in: which address it was, and proof. */
export const cookieName = (tokenHash: string) => `grid-invoice-${tokenHash.slice(0, 16)}`;
export const cookieValue = (token: string, secret: string, recipientIndex: number) => `${recipientIndex}.${sha256(`${token}:${secret}:${recipientIndex}`)}`;
/** Which address's code this browser typed in, or null when it hasn't (or the link changed). */
export function cookieRecipient(token: string, secret: string, cookie: string | undefined): number | null {
  const match = /^(\d{1,2})\.([0-9a-f]{64})$/.exec(cookie ?? "");
  if (!match) return null;
  const index = Number(match[1]);
  const expected = Buffer.from(cookieValue(token, secret, index));
  const given = Buffer.from(cookie!);
  return expected.length === given.length && timingSafeEqual(expected, given) ? index : null;
}

/** The lines added to an email that has the link: what's there and how to open it. */
export function filesLinkEmailLines(link: string, count: number): string[] {
  return ["", `Photos and files for this job (${count}):`, link, "You'll be asked for a code, which we'll email to this address."];
}

