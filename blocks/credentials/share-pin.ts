// The optional PIN on a Wallet link: how it's stored, checked and
// remembered after it's typed in. No database here, so the tests use it.
//
// The PIN is never in the link and never stored as typed: only a salted
// scrypt hash. After 5 wrong tries the link locks for 15 minutes.
// Once the right PIN is typed, the browser keeps a cookie made from the
// token and the PIN's hash, so changing the PIN (or turning it off and on)
// asks everyone for it again.

import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const PIN_PATTERN = /^\d{4,6}$/;
export const PIN_TRIES = 5;
export const PIN_LOCK_MINUTES = 15;
/** How long a typed-in PIN is remembered on that phone or computer (never past the link's end). */
export const PIN_REMEMBER_HOURS = 12;

const KEY_LENGTH = 32;

export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, KEY_LENGTH);
  return ["scrypt", salt.toString("base64"), hash.toString("base64")].join(":");
}

export function pinMatches(pin: string, stored: string): boolean {
  const [kind, salt, hash] = stored.split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const typed = scryptSync(pin, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(typed, expected);
}

/** The cookie's name for one link (a piece of the token's hash, so links don't share one). */
export const unlockCookieName = (tokenHash: string) => `grid-wallet-${tokenHash.slice(0, 16)}`;

/** What the cookie holds once the PIN is right. Only someone with the token and the stored hash can make it. */
export const unlockCookieValue = (token: string, pinHash: string) => createHash("sha256").update(`${token}:${pinHash}`).digest("base64url");

export function unlockCookieMatches(token: string, pinHash: string, cookie: string | undefined): boolean {
  if (!cookie) return false;
  const expected = Buffer.from(unlockCookieValue(token, pinHash));
  const given = Buffer.from(cookie);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** After a wrong PIN: the new count, and when the link unlocks again if that was the last try. */
export function afterWrongPin(failedCount: number, now = Date.now()): { failedPinCount: number; pinLockedUntil: Date | null } {
  const tries = failedCount + 1;
  if (tries >= PIN_TRIES) return { failedPinCount: 0, pinLockedUntil: new Date(now + PIN_LOCK_MINUTES * 60_000) };
  return { failedPinCount: tries, pinLockedUntil: null };
}
