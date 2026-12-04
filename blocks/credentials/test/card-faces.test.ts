import { test } from "node:test";
import assert from "node:assert/strict";
import { cardDate, cardFaceFor, cardHeading, fitOnCard, groupedNumber, licenceGrade, suggestedIssuer } from "../card-faces.ts";

test("Energy Safe Victoria licences get the ESV face, however the issuer is typed", () => {
  assert.equal(cardFaceFor({ type: "electrical-licence", issuer: "Energy Safe Victoria" }), "esv-electrical");
  assert.equal(cardFaceFor({ type: "electrical-licence", issuer: "EnergySafe Vic" }), "esv-electrical");
  assert.equal(cardFaceFor({ type: "electrical-licence", issuer: "ESV" }), "esv-electrical");
  assert.equal(cardFaceFor({ type: "electrical-contractor", issuer: "energy safe victoria" }), "esv-electrical");
  // Another state's regulator, or no issuer: Grid's plain card.
  assert.equal(cardFaceFor({ type: "electrical-licence", issuer: "Fair Trading NSW" }), "generic");
  assert.equal(cardFaceFor({ type: "electrical-licence", issuer: null }), "generic");
  assert.equal(cardFaceFor({ type: "electrical-licence", issuer: "  " }), "generic");
});

test("WorkSafe Victoria cards get the WorkSafe face, only for its own card types", () => {
  assert.equal(cardFaceFor({ type: "white-card", issuer: "WorkSafe Victoria" }), "worksafe-vic");
  assert.equal(cardFaceFor({ type: "high-risk-work", issuer: "Worksafe Vic" }), "worksafe-vic");
  assert.equal(cardFaceFor({ type: "white-card", issuer: "Work Safe VIC" }), "worksafe-vic");
  assert.equal(cardFaceFor({ type: "white-card", issuer: "SafeWork NSW" }), "generic");
  assert.equal(cardFaceFor({ type: "white-card", issuer: "WorkSafe WA" }), "generic");
  assert.equal(cardFaceFor({ type: "ewp", issuer: "WorkSafe Victoria" }), "generic");
});

test("the licence grade from the class words", () => {
  assert.equal(licenceGrade("A-grade"), "A");
  assert.equal(licenceGrade("A grade"), "A");
  assert.equal(licenceGrade("a Grade Electrician"), "A");
  assert.equal(licenceGrade("Grade B"), "B");
  assert.equal(licenceGrade("Restricted"), null);
  assert.equal(licenceGrade(""), null);
});

test("words on the card", () => {
  assert.equal(cardHeading("electrical-licence"), "Electrician's Licence");
  assert.equal(cardHeading("white-card"), "Construction Induction");
  assert.equal(cardHeading("ewp", "EWP licence (yellow card)"), "EWP licence");
  assert.equal(cardHeading("other", "Forklift licence"), "Forklift licence");
  assert.equal(cardDate("2028-12-31"), "12/28");
  assert.equal(cardDate(null), null);
  assert.equal(fitOnCard("Jo Smith", 20), "Jo Smith");
  assert.equal(fitOnCard("Bartholomew Montgomery-Fitzwilliam", 20), "Bartholomew Montgom…");
  assert.equal(groupedNumber("A1234567"), "A123 4567");
  assert.equal(groupedNumber("1234 5678 90"), "1234 5678 90");
  assert.equal(groupedNumber("12345"), "12345");
  assert.equal(groupedNumber(" REC  12345 "), "REC 12345");
  assert.equal(cardHeading("electrical-contractor"), "Electrical Contractor");
});

test("an issuer is offered only where Grid has a card face", () => {
  assert.equal(suggestedIssuer("electrical-licence"), "Energy Safe Victoria");
  assert.equal(suggestedIssuer("white-card"), "WorkSafe Victoria");
  assert.equal(suggestedIssuer("ewp"), null);
  assert.equal(cardFaceFor({ type: "white-card", issuer: suggestedIssuer("white-card") }), "worksafe-vic");
});
