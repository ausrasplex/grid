import { test } from "node:test";
import assert from "node:assert/strict";
import { cardDate, cardHeading, fitOnCard, groupedNumber } from "../card-words.ts";

test("the heading is the ticket's title without the words in brackets", () => {
  assert.equal(cardHeading("White Card (construction induction)"), "White Card");
  assert.equal(cardHeading("EWP licence (yellow card)"), "EWP licence");
  assert.equal(cardHeading("Electrical licence"), "Electrical licence");
  assert.equal(cardHeading(""), "Ticket");
});

test("words on the card", () => {
  assert.equal(cardDate("2028-12-31"), "12/28");
  assert.equal(cardDate(null), null);
  assert.equal(fitOnCard("Jo Smith", 20), "Jo Smith");
  assert.equal(fitOnCard("Bartholomew Montgomery-Fitzwilliam", 20), "Bartholomew Montgom…");
  assert.equal(groupedNumber("A1234567"), "A123 4567");
  assert.equal(groupedNumber("1234 5678 90"), "1234 5678 90");
  assert.equal(groupedNumber("12345"), "12345");
  assert.equal(groupedNumber(" REC  12345 "), "REC 12345");
});
