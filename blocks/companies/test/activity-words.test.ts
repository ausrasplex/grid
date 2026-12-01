import { test } from "node:test";
import assert from "node:assert/strict";
import { clientOf, plainWordMatches, searchWords, summaryOf, whatOf } from "../activity-words.ts";

test("activity lines read as plain English", () => {
  assert.equal(summaryOf("SiteNote", "deleted"), "Deleted a site note");
  assert.equal(summaryOf("Project", "created"), "Added a job");
  assert.equal(summaryOf("JobPhoto", "added"), "Added a photo");
  assert.equal(summaryOf("User", "email_changed"), "Account: email changed");
  assert.equal(summaryOf("Building", "basements_to_parking"), "Building: basements to parking");
});

test("the thing's name comes from the details when there is one", () => {
  assert.equal(whatOf({ title: "Lockbox", body: "4512" }), "Lockbox");
  assert.equal(whatOf({ before: { name: "Level 3" } }), "Level 3");
  assert.equal(whatOf({ from: "a@b.com", to: "c@d.com" }), "c@d.com");
  assert.equal(whatOf(null), null);
  assert.equal(whatOf(["x"]), null);
});

test("a client opening an email is who did it", () => {
  assert.equal(summaryOf("SentEmail", "opened"), "Client email: opened");
  assert.equal(summaryOf("SentEmail", "link_opened"), "Client email: link opened");
  assert.equal(clientOf({ client: "jane@example.com", title: "Quote Q-1040" }), "jane@example.com");
  assert.equal(clientOf({ title: "Quote Q-1040" }), null);
  assert.equal(clientOf(null), null);
});

test("search finds the plain words the log shows", () => {
  assert.deepEqual(searchWords("  Quote   jane@example.com quote "), ["quote", "jane@example.com"]);
  assert.ok(plainWordMatches("client email").entityTypes.includes("SentEmail"));
  assert.ok(plainWordMatches("photo").entityTypes.includes("JobPhoto"));
  assert.ok(plainWordMatches("returned").actions.includes("return"));
  assert.deepEqual(plainWordMatches("zzzz"), { entityTypes: [], actions: [] });
});

test("the email tracking switch reads plainly", () => {
  assert.equal(summaryOf("EmailTracking", "switched_on"), "Email tracking: switched on");
  assert.equal(summaryOf("EmailTracking", "switched_off"), "Email tracking: switched off");
});

test("a link checker's visit reads plainly", () => {
  assert.equal(summaryOf("SentEmail", "checked_by_link_checker"), "Client email: checked by link checker");
});
