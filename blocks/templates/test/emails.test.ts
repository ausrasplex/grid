import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanValues, embedPictures, fallbackDetailsLine, missingDetails, singleQuotesInStyles, textFromHtml } from "../email-rules.ts";
import { emailSettingFields, emailStarter, emailTypeParts, firstName, placeholder } from "../email-types.ts";

const business = { name: "Sparks Electrical", phone: "0400 123 456", email: "office@sparks.com.au", address: "12 Smith St, Brunswick VIC 3056" };

test("an email's plain text: the words in order, links written out, the hidden preview line and pictures left out", () => {
  const html =
    '<html><body><div class="preheader" style="display:none">Valid until 31 Dec</div>' +
    '<table><tr><td><img src="cid:logo" alt="Sparks"><div>Sparks Electrical</div></td></tr>' +
    '<tr><td><p>Hi Sam,</p><p>Please find attached our quote.</p></td></tr>' +
    '<tr><td><table><tr><td class="muted detail-label">Total</td><td>$1,980.00</td></tr></table></td></tr>' +
    '<tr><td><a href="https://grid.example.com/q/abc">View and accept</a></td></tr></table></body></html>';
  const text = textFromHtml(html);
  assert.ok(!text.includes("Valid until"), "the preview line isn't in the text");
  assert.ok(text.indexOf("Hi Sam,") < text.indexOf("Please find attached"));
  assert.match(text, /^Total: \$1,980\.00$/m);
  assert.match(text, /View and accept \(https:\/\/grid\.example\.com\/q\/abc\)/);
  assert.ok(!/\n{3,}/.test(text));
});

test("required details: name, a phone or email, and the address, only when Branding has them", () => {
  assert.deepEqual(missingDetails("Sparks Electrical · 12 Smith St, Brunswick VIC 3056 · 0400123456", business), []);
  assert.deepEqual(missingDetails("Hi Sam", business), ["Business name", "Phone or email", "Address"]);
  // Email instead of phone is enough; spacing and case don't matter.
  assert.deepEqual(missingDetails("SPARKS  ELECTRICAL\noffice@sparks.com.au\n12 Smith St,  Brunswick VIC 3056", business), []);
  // Nothing in Branding: nothing to ask for but the name.
  assert.deepEqual(missingDetails("Sparks Electrical", { name: "Sparks Electrical", phone: null, email: null, address: null }), []);
  assert.equal(fallbackDetailsLine(business), "Sparks Electrical  ·  12 Smith St, Brunswick VIC 3056  ·  0400 123 456  ·  office@sparks.com.au");
});

test("placeholder values from a Block: text, dates and amounts kept, anything else dropped", () => {
  const values = cleanValues({
    quote_number: "Q-1040",
    revision: 2,
    view_link: null,
    due: { kind: "date", iso: "2026-12-17T00:00:00.000Z" },
    total: { kind: "money", cents: 198000, currency: "AUD", locale: "en-AU" },
    sneaky: { html: "<b>" },
    "Bad Name": "x",
  });
  assert.deepEqual(values, {
    quote_number: "Q-1040",
    revision: "2",
    view_link: null,
    due: { kind: "date", iso: "2026-12-17T00:00:00.000Z" },
    total: { kind: "money", cents: 198000, currency: "AUD", locale: "en-AU" },
  });
});

test("pictures go as attachments shown in the email, the same picture once", () => {
  const png = Buffer.from("fake png").toString("base64");
  const { html, pictures } = embedPictures(`<img src="data:image/png;base64,${png}"><img src="data:image/png;base64,${png}"><img src="https://x/y.png">`);
  assert.equal(pictures.length, 1);
  assert.equal(pictures[0]!.contentType, "image/png");
  assert.equal(Buffer.from(pictures[0]!.content).toString(), "fake png");
  assert.equal(html, `<img src="cid:${pictures[0]!.cid}"><img src="cid:${pictures[0]!.cid}"><img src="https://x/y.png">`);
});

test("an email type: starters keep their subject, sample values come from the placeholders", async () => {
  const parts = emailTypeParts({
    subject: "Quote {quote_number}",
    placeholders: [placeholder("quote_number", "Quote", "The number", "Q-1040"), placeholder("view_link", "Quote", "Link", "")],
    starters: [{ key: "standard", name: "Standard", description: "", isDefault: true, subject: "Your quote {quote_number}", preheader: "Have a look", body: [emailStarter.header(), emailStarter.message()] }],
  });
  assert.deepEqual(parts.sample(), { quote_number: "Q-1040", view_link: null });
  assert.deepEqual(parts.starters[0]!.settings, { subject: "Your quote {quote_number}", preheader: "Have a look" });
  assert.equal(parts.starters[0]!.content.page.background, "theme:light");
  assert.deepEqual(parts.starters[0]!.content.body.map((node) => node.type), ["email.header", "email.message"]);
  assert.deepEqual((await parts.settings!({} as never)).map((field) => field.key), emailSettingFields("").map((field) => field.key));
  assert.equal(firstName("  Sam  Taylor "), "Sam");
  assert.equal(firstName(""), null);
});

test("a font's name in quotes inside style=\"\" uses single quotes, so the CSS can be put onto the elements", () => {
  assert.equal(
    singleQuotesInStyles('<p style="font-family:&quot;Roboto&quot;, Arial">Say &quot;hi&quot;</p><p style="color:red">x</p>'),
    "<p style=\"font-family:'Roboto', Arial\">Say &quot;hi&quot;</p><p style=\"color:red\">x</p>",
  );
});
