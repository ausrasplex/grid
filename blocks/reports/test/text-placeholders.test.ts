import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXT_PLACEHOLDERS, fillReportText, itemTextValues, misplacedPlaceholders, reportTextValues, type ReportTextFacts } from "../text-placeholders.ts";

const facts: ReportTextFacts = {
  site: { name: "Thomas Drive", street: "20 Thomas Drive", suburb: "Sunshine West", state: "VIC", postcode: "3020", address: "20 Thomas Drive, Sunshine West VIC 3020" },
  job: { name: "Leaking meter", number: "J-1042" },
  report: { number: "R-1001", title: "Plumbing inspection", day: "2026-12-10", itemTitles: ["Leaking meter", "Corroded valve in {room}"] },
  client: { name: "Sam Lee", business: null, phone: "0411 222 333", email: null, address: null },
  preparedBy: { name: "Jamie Spark", licence: "Electrical licence A123456" },
  company: { name: "Sparks Electrical", phone: null, email: "office@sparks.com.au", abn: null, licence: null },
};
const values = reportTextValues(facts);

test("{site} is the street and suburb", () => {
  assert.equal(fillReportText("I attended {site} today and witnessed a leaking water mains meter.", values), "I attended 20 Thomas Drive, Sunshine West today and witnessed a leaking water mains meter.");
  assert.equal(fillReportText("{site_address}", values), "20 Thomas Drive, Sunshine West VIC 3020");
});

test("dates, days and filters", () => {
  assert.equal(fillReportText("{day}", values), "Thursday");
  assert.equal(fillReportText("{date_long}", values), "Thursday 10 December 2026");
  assert.equal(fillReportText('{date|date:"d/MM/yyyy"}', values), "10/12/2026");
  assert.equal(fillReportText("{suburb|upper}", values), "SUNSHINE WEST");
});

test("empty ones use the fallback or show nothing", () => {
  assert.equal(fillReportText("Hi {client_first_name|there},", values), "Hi Sam,");
  assert.equal(fillReportText("For {client_or_business}", values), "For Sam Lee");
  assert.equal(fillReportText("Email: {client_email|not given}", values), "Email: not given");
  assert.equal(fillReportText("[{company_phone}]", values), "[]");
});

test("a typo stays as typed so it shows", () => {
  assert.equal(fillReportText("At {sitee}", values), "At {sitee}");
  assert.equal(fillReportText("No placeholders here", values), "No placeholders here");
});

test("an item's own values sit on top of the report's", () => {
  const itemValues = itemTextValues(values, { number: 2, title: "Corroded valve", severity: "High", building: null, level: "Ground floor", room: "Laundry", location: "Ground floor · Laundry", photoCount: 3 });
  assert.equal(fillReportText("Item {item_number} ({severity}) in the {room|lower} at {site}, {photo_count} photos", itemValues), "Item 2 (High) in the laundry at 20 Thomas Drive, Sunshine West, 3 photos");
  assert.equal(fillReportText("{building|the main building}", itemValues), "the main building");
});

test("the items list and count", () => {
  assert.equal(values.item_count, "2");
  assert.equal(values.items_list, "1. Leaking meter\n2. Corroded valve in {room}");
});

test("item placeholders in a Section are flagged", () => {
  assert.deepEqual(misplacedPlaceholders("At {site} in the {room} and {room}", false), ["room"]);
  assert.deepEqual(misplacedPlaceholders("At {site} in the {room}", true), []);
});

test("every placeholder has a value and a unique name", () => {
  const itemValues = itemTextValues(values, { number: 1, title: "", severity: null, building: null, level: null, room: null, location: null, photoCount: 0 });
  const names = TEXT_PLACEHOLDERS.map((placeholder) => placeholder.name);
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.ok(name in itemValues, `${name} has no value`);
});
