import { test } from "node:test";
import assert from "node:assert/strict";
import { fillText, formatDate, hasValue, placeholdersIn, unknownPlaceholders } from "../placeholders.ts";
import { cleanContent, cleanFields, cleanRich, contrastRatio, newElement, textsIn, type ElementShape } from "../content.ts";

const values = {
  client_name: "sam lee",
  client_contact_name: null,
  quote_total: { kind: "money" as const, cents: 440000, currency: "AUD", locale: "en-AU" },
  quote_date: { kind: "date" as const, iso: new Date(2026, 11, 3, 12).toISOString() },
};

test("placeholders fill in, with fallbacks and filters", () => {
  assert.equal(fillText("Hi {client_name|title}", values), "Hi Sam Lee");
  assert.equal(fillText("Attn {client_contact_name|Sir/Madam}", values), "Attn Sir/Madam");
  assert.equal(fillText("Total {quote_total}", values), "Total $4,400.00");
  assert.equal(fillText('{quote_date|date:"EEEE d MMMM yyyy"}', values), "Thursday 3 December 2026");
  assert.equal(fillText("{quote_date}", values), "3 Dec 2026");
  assert.equal(fillText("{client_name|upper}", values), "SAM LEE");
  // Unknown ones disappear on documents but stay visible in the editor.
  assert.equal(fillText("x{nope}y", values), "xy");
  assert.equal(fillText("x{nope}y", values, { keepUnknown: true }), "x{nope}y");
  // Not placeholders: braces with capitals or spaces stay as typed.
  assert.equal(fillText("{Not one} {also not}", values), "{Not one} {also not}");
});

test("placeholder helpers", () => {
  assert.deepEqual(placeholdersIn('{a|date:"d|M"}{b|x}').map((use) => [use.name, use.filters.map((filter) => filter.argument), use.fallback]), [
    ["a", ["d|M"], null],
    ["b", [], "x"],
  ]);
  assert.deepEqual(unknownPlaceholders("{client_name} {client_nmae}", ["client_name"]), ["client_nmae"]);
  assert.equal(hasValue(values, "client_contact_name"), false);
  assert.equal(hasValue(values, "quote_total"), true);
  assert.equal(formatDate(new Date(2026, 0, 5), "dd/MM/yy"), "05/01/26");
});

const shapes: ElementShape[] = [
  { type: "heading", fields: [{ key: "text", label: "Heading", kind: "text", default: "Heading" }, { key: "level", label: "Level", kind: "select", choices: [{ value: "1", label: "1" }, { value: "2", label: "2" }], default: "2" }], styleGroups: ["colours", "spacing"] },
  { type: "columns", fields: [{ key: "count", label: "Count", kind: "select", choices: [{ value: "2", label: "2" }, { value: "3", label: "3" }], default: "2" }], styleGroups: [], slots: (options) => (options.count === "3" ? 3 : 2) },
  { type: "accept", fields: [], styleGroups: [], single: true },
];

test("content is cleaned: unknown elements, bad values and repeats are dropped", () => {
  const content = cleanContent(
    {
      page: { size: "A3", orientation: "landscape", margins: "wide", background: "javascript:alert(1)" },
      defaults: { fontFamily: "Comic Sans", fontSize: "lg", textColor: "#123456" },
      footer: { text: "Page {page}\nof {pages}", pageNumbers: false },
      body: [
        { id: "a", type: "heading", options: { text: "Hello {client_name}", level: "9", extra: "<script>" }, style: { textColor: "red", spaceBelow: 999 } },
        { id: "a", type: "heading", options: {} },
        { type: "script", options: {} },
        { id: "c", type: "columns", options: { count: "3" }, children: [[{ type: "heading", options: { text: "In a column" } }], [{ type: "nope" }]] },
        { type: "accept" },
        { type: "accept" },
      ],
    },
    shapes,
  );
  assert.equal(content.page.size, "A4");
  assert.equal(content.page.orientation, "landscape");
  assert.equal(content.page.background, "");
  assert.equal(content.defaults.fontFamily, "theme");
  assert.equal(content.defaults.textColor, "#123456");
  assert.equal(content.footer.text, "Page {page} of {pages}");
  assert.equal(content.body.length, 4);
  const [heading, second, columns] = content.body;
  assert.deepEqual(heading!.options, { text: "Hello {client_name}", level: "2" });
  assert.equal(heading!.style.textColor, "");
  assert.equal(heading!.style.spaceBelow, 72);
  assert.notEqual(second!.id, "a");
  assert.equal(columns!.children!.length, 3);
  assert.equal(columns!.children![0]![0]!.options.text, "In a column");
  assert.deepEqual(columns!.children![1], []);
  assert.deepEqual(textsIn(content, shapes).filter(Boolean), ["Page {page} of {pages}", "Hello {client_name}", "Heading", "In a column"]);
});

test("rich text keeps only what Grid draws", () => {
  const rich = cleanRich({
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Hi ", marks: [{ type: "bold" }, { type: "evil" }] }, { type: "placeholder", attrs: { name: "client_name" } }] },
      { type: "paragraph", content: [{ type: "text", text: "link", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
      { type: "iframe", attrs: { src: "x" } },
      { type: "placeholder", attrs: { name: "<b>" } },
    ],
  });
  assert.deepEqual(rich, {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Hi ", marks: [{ type: "bold" }] }, { type: "placeholder", attrs: { name: "client_name" } }] },
      { type: "paragraph", content: [{ type: "text", text: "link" }] },
    ],
  });
});

test("fields keep values from their lists and ranges", () => {
  const fields = [
    { key: "size", label: "Size", kind: "number" as const, min: 0, max: 10, default: 4 },
    { key: "sides", label: "Sides", kind: "multi" as const, choices: [{ value: "top", label: "Top" }, { value: "left", label: "Left" }], default: ["top"] },
    { key: "colour", label: "Colour", kind: "color" as const, default: "" },
    { key: "picture", label: "Picture", kind: "image" as const, default: "" },
  ];
  assert.deepEqual(cleanFields(fields, { size: 50, sides: ["left", "bottom"], colour: "theme:accent", picture: "../../etc/passwd" }), { size: 10, sides: ["left"], colour: "theme:accent", picture: "" });
  const element = newElement(shapes[1]!, { count: "3" });
  assert.equal(element.children!.length, 3);
});

test("contrast warning works out WCAG ratios", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff")), 21);
  assert.ok(contrastRatio("#ffff00", "#ffffff") < 4.5);
});
