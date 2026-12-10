import { test } from "node:test";
import assert from "node:assert/strict";
import { reachProblem, txtHoldsToken } from "../address-rules.ts";

test("the TXT check joins DNS's pieces and wants an exact match", () => {
  assert.equal(txtHoldsToken([["v=spf1 -all"], ["grid-abc", "def"]], "grid-abcdef"), true);
  assert.equal(txtHoldsToken([[" grid-abcdef "]], "grid-abcdef"), true);
  assert.equal(txtHoldsToken([["grid-abcdef-extra"]], "grid-abcdef"), false);
  assert.equal(txtHoldsToken([], "grid-abcdef"), false);
});

test("reach problems are explained in plain words", () => {
  assert.match(reachProblem("app.x.com.au", Object.assign(new Error("fetch failed"), { cause: { code: "ENOTFOUND" } })), /can't be found yet/);
  assert.match(reachProblem("app.x.com.au", Object.assign(new Error("timeout"), { name: "TimeoutError" })), /didn't answer in time/);
  assert.match(reachProblem("app.x.com.au", Object.assign(new Error("fetch failed"), { cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } })), /certificate/);
  assert.match(reachProblem("app.x.com.au", new Error("something else")), /Couldn't open app.x.com.au/);
});
