import { test } from "node:test";
import assert from "node:assert/strict";
import { PIN_LOCK_MINUTES, afterWrongPin, hashPin, pinMatches, unlockCookieMatches, unlockCookieValue } from "../share-pin.ts";

test("a PIN is stored hashed and checked", () => {
  const stored = hashPin("4821");
  assert.ok(!stored.includes("4821"));
  assert.ok(pinMatches("4821", stored));
  assert.ok(!pinMatches("4822", stored));
  // The same PIN hashes differently each time (salted).
  assert.notEqual(hashPin("4821"), stored);
  assert.ok(!pinMatches("4821", "not-a-hash"));
});

test("the unlock cookie only matches the link and PIN it was made for", () => {
  const stored = hashPin("123456");
  const cookie = unlockCookieValue("token-one", stored);
  assert.ok(unlockCookieMatches("token-one", stored, cookie));
  assert.ok(!unlockCookieMatches("token-two", stored, cookie));
  // A new PIN asks again.
  assert.ok(!unlockCookieMatches("token-one", hashPin("123456"), cookie));
  assert.ok(!unlockCookieMatches("token-one", stored, undefined));
});

test("5 wrong tries lock the link for 15 minutes", () => {
  const now = Date.parse("2026-11-29T11:00:00Z");
  assert.deepEqual(afterWrongPin(0, now), { failedPinCount: 1, pinLockedUntil: null });
  assert.deepEqual(afterWrongPin(3, now), { failedPinCount: 4, pinLockedUntil: null });
  assert.deepEqual(afterWrongPin(4, now), { failedPinCount: 0, pinLockedUntil: new Date(now + PIN_LOCK_MINUTES * 60_000) });
});
