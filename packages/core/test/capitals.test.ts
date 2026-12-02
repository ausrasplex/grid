import { test } from "node:test";
import assert from "node:assert/strict";
import { capitalWords, capitalWordsOrNull, titleCase } from "../src/capitals.ts";
import { toAddress } from "../src/address.ts";

test("capital first letters on each word", () => {
  assert.equal(capitalWords("john smith"), "John Smith");
  assert.equal(capitalWords("abc electrical pty ltd"), "Abc Electrical Pty Ltd");
  assert.equal(capitalWords("smith-jones (site office)"), "Smith-Jones (Site Office)");
  assert.equal(capitalWords("2/12 the strand"), "2/12 The Strand");
});

test("capitals already typed are kept", () => {
  assert.equal(capitalWords("ABC Electrical"), "ABC Electrical");
  assert.equal(capitalWords("McDonald"), "McDonald");
  assert.equal(capitalWords("john's place"), "John's Place");
  assert.equal(capitalWords("12a smith st"), "12a Smith St");
});

test("optional values pass through", () => {
  assert.equal(capitalWordsOrNull(null), null);
  assert.equal(capitalWordsOrNull(undefined), undefined);
  assert.equal(capitalWordsOrNull("jane"), "Jane");
});

test("addresses from a request get capital first letters", () => {
  const parts = toAddress({ street: "12 george st", suburb: "north parramatta", state: "nsw", postcode: "2151" });
  assert.equal(parts.street, "12 George St");
  assert.equal(parts.suburb, "North Parramatta");
  const line = toAddress("12 smith st, brunswick vic 3056");
  assert.equal(line.street, "12 Smith St");
  assert.equal(line.suburb, "Brunswick");
});

test("card titles in title case", () => {
  assert.equal(titleCase("Name & address"), "Name & Address");
  assert.equal(titleCase("Buildings and levels"), "Buildings and Levels");
  assert.equal(titleCase("the client's link"), "The Client's Link");
  assert.equal(titleCase("Plans & PDFs"), "Plans & PDFs");
  assert.equal(titleCase("Sign-offs on this sheet"), "Sign-offs on This Sheet");
  assert.equal(titleCase("Storage: of this job"), "Storage: Of This Job");
  assert.equal(titleCase("How this job came in"), "How This Job Came In");
});

test("titleCase on job names keeps trade capitals", () => {
  assert.equal(titleCase("switchboard upgrade and smoke alarms"), "Switchboard Upgrade and Smoke Alarms");
  assert.equal(titleCase("LED downlights to level 2"), "LED Downlights to Level 2");
});
