import { test } from "node:test";
import assert from "node:assert/strict";
import { complete, connectionChanged, fromNameFor, inUse, serverAnswer, type BusinessEmailRow } from "../rules.ts";

const saved: BusinessEmailRow = {
  enabled: true,
  host: "smtp.gmail.com",
  port: 465,
  security: "ssl",
  username: "office@sparkyco.com.au",
  passwordEnc: "encrypted-1",
  fromName: "Sparky Co",
  fromAddress: "office@sparkyco.com.au",
  verifiedAt: new Date("2026-11-30T10:00:00Z"),
};

test("new details always need checking", () => {
  assert.equal(connectionChanged(null, saved), true);
});

test("changing the server, port, security, login, password or From address needs checking again", () => {
  assert.equal(connectionChanged(saved, { ...saved, host: "smtp.office365.com" }), true);
  assert.equal(connectionChanged(saved, { ...saved, port: 587 }), true);
  assert.equal(connectionChanged(saved, { ...saved, security: "starttls" }), true);
  assert.equal(connectionChanged(saved, { ...saved, username: "dave@sparkyco.com.au" }), true);
  assert.equal(connectionChanged(saved, { ...saved, passwordEnc: "encrypted-2" }), true);
  assert.equal(connectionChanged(saved, { ...saved, fromAddress: "quotes@sparkyco.com.au" }), true);
});

test("the From name, or the From address in different capitals, doesn't", () => {
  assert.equal(connectionChanged(saved, { ...saved, fromName: "Sparky Co Electrical" } as BusinessEmailRow), false);
  assert.equal(connectionChanged(saved, { ...saved, fromAddress: "Office@SparkyCo.com.au" }), false);
});

test("the business's own server is only used when it's on, filled in and has worked", () => {
  assert.equal(inUse(saved), true);
  assert.equal(inUse(null), false);
  assert.equal(inUse({ ...saved, enabled: false }), false);
  assert.equal(inUse({ ...saved, verifiedAt: null }), false);
  assert.equal(inUse({ ...saved, host: "" }), false);
  assert.equal(complete({ ...saved, fromAddress: "" }), false);
});

test("a blank From name uses the business's name", () => {
  assert.equal(fromNameFor({ fromName: "  " }, "Sparky Co"), "Sparky Co");
  assert.equal(fromNameFor({ fromName: "Dave at Sparky Co" }, "Sparky Co"), "Dave at Sparky Co");
});

test("the email server's answer is tidied and kept short", () => {
  assert.equal(serverAnswer(new Error("Invalid login:\n 535 5.7.8  Username and Password not accepted")), "Invalid login: 535 5.7.8 Username and Password not accepted");
  assert.equal(serverAnswer(new Error("x".repeat(500))).length, 300);
  assert.equal(serverAnswer(""), "No answer from the email server");
});
