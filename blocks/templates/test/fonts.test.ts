import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanContent, cleanValue } from "../content.ts";
import {
  FONT_STACKS,
  familySlug,
  fontFaceCss,
  fontLabel,
  fontStack,
  fontsUsed,
  googleCssAddress,
  googleStyles,
  isFontValue,
  parseFontFaces,
  pickFaces,
  styleFromNames,
} from "../fonts-rules.ts";

test("a font is a built-in name, a folder font or a Google Font, with a safe name", () => {
  assert.ok(isFontValue("sans"));
  assert.ok(isFontValue("google:Open Sans"));
  assert.ok(isFontValue("folder:Trebuchet MS"));
  assert.ok(!isFontValue("comic"), "not a built-in");
  assert.ok(!isFontValue('google:Evil"; } body { color: red'), "nothing that could break out of the CSS");
  assert.ok(!isFontValue("folder:../../etc/passwd"));
  assert.ok(!isFontValue("google: Roboto"), "no stray spaces");
  assert.equal(fontLabel("google:Open Sans"), "Open Sans");
  assert.equal(fontLabel("theme"), "Business font");
});

test("the CSS for a font falls back to the right kind of built-in font", () => {
  assert.equal(fontStack("serif"), FONT_STACKS.serif);
  assert.equal(fontStack("google:Merriweather", { "google:Merriweather": "Serif" }), `"Merriweather", ${FONT_STACKS.serif}`);
  assert.equal(fontStack("folder:Verdana"), `"Verdana", ${FONT_STACKS.sans}`);
  assert.equal(fontStack("rubbish"), FONT_STACKS.theme);
});

test("a template keeps a downloaded or folder font, and drops anything else", () => {
  const content = cleanContent(
    {
      defaults: { fontFamily: "google:Roboto" },
      body: [
        { id: "a", type: "text", options: {}, style: { fontFamily: "folder:Verdana" } },
        { id: "b", type: "text", options: {}, style: { fontFamily: "<script>" } },
        { id: "c", type: "columns", options: {}, style: {}, children: [[{ id: "d", type: "text", options: {}, style: { fontFamily: "google:Lobster" } }]] },
      ],
    },
    [
      { type: "text", fields: [], styleGroups: ["text"] },
      { type: "columns", fields: [], styleGroups: [], slots: () => 1 },
    ],
  );
  assert.equal(content.defaults.fontFamily, "google:Roboto");
  assert.equal(content.body[0]!.style.fontFamily, "folder:Verdana");
  assert.equal(content.body[1]!.style.fontFamily, "", "a bad font goes back to the template's font");
  assert.deepEqual(fontsUsed(content), ["google:Roboto", "folder:Verdana", "google:Lobster"]);
  assert.equal(cleanContent({ defaults: { fontFamily: "nope" } }, []).defaults.fontFamily, "theme");
  assert.equal(cleanValue({ key: "fontFamily", label: "Font", kind: "font", default: "" }, "google:Roboto"), "google:Roboto");
});

test("only the faces text can use: regular, bold, italic, bold italic, each the closest", () => {
  const full = googleStyles(["100", "300", "400", "500", "700", "900", "400i", "700i", "bogus"]);
  assert.deepEqual(pickFaces(full), [
    { weight: 400, italic: false },
    { weight: 700, italic: false },
    { weight: 400, italic: true },
    { weight: 700, italic: true },
  ]);
  // A display font with one style: just that.
  assert.deepEqual(pickFaces(googleStyles(["400"])), [{ weight: 400, italic: false }]);
  // Light and semi-bold only: the closest of each, and no fake bold.
  assert.deepEqual(pickFaces(googleStyles(["300", "600"])), [
    { weight: 300, italic: false },
    { weight: 600, italic: false },
  ]);
  assert.deepEqual(pickFaces(googleStyles(["300"])), [{ weight: 300, italic: false }]);
});

test("Google's address asks for exactly those faces, in the order Google needs", () => {
  assert.equal(
    googleCssAddress("Open Sans", [
      { weight: 700, italic: true },
      { weight: 400, italic: false },
      { weight: 400, italic: true },
      { weight: 700, italic: false },
    ]),
    "https://fonts.googleapis.com/css2?family=Open+Sans:ital,wght@0,400;0,700;1,400;1,700",
  );
  assert.equal(googleCssAddress("Lobster", [{ weight: 400, italic: false }]), "https://fonts.googleapis.com/css2?family=Lobster:wght@400");
});

test("font files only come from Google's own font server", () => {
  const css = `
    @font-face { font-family: 'Roboto'; font-style: italic; font-weight: 400; src: url(https://fonts.gstatic.com/s/roboto/v51/a.ttf) format('truetype'); }
    @font-face { font-family: 'Roboto'; font-style: normal; font-weight: 700; src: url(https://fonts.gstatic.com/s/roboto/v51/b.ttf) format('truetype'); }
    @font-face { font-family: 'Roboto'; font-style: normal; font-weight: 400; src: url(https://evil.example.com/c.ttf) format('truetype'); }`;
  assert.deepEqual(parseFontFaces(css), [
    { url: "https://fonts.gstatic.com/s/roboto/v51/a.ttf", weight: 400, italic: true },
    { url: "https://fonts.gstatic.com/s/roboto/v51/b.ttf", weight: 700, italic: false },
  ]);
});

test("folder fonts: weight and italic from the font's own details", () => {
  assert.deepEqual(styleFromNames("Bold Italic", 700, -12), { weight: 700, italic: true });
  assert.deepEqual(styleFromNames("Regular", 400, 0), { weight: 400, italic: false });
  assert.deepEqual(styleFromNames("SemiBold", undefined, undefined), { weight: 600, italic: false });
  assert.deepEqual(styleFromNames("Oblique", 0, 0), { weight: 400, italic: true });
});

test("@font-face rules and folder names", () => {
  assert.equal(
    fontFaceCss("Open Sans", [{ weight: 700, italic: true, source: "data:font/ttf;base64,AAAA", format: "truetype" }]),
    '@font-face { font-family: "Open Sans"; font-style: italic; font-weight: 700; src: url(data:font/ttf;base64,AAAA) format("truetype"); }',
  );
  assert.equal(familySlug("Open Sans"), "open-sans");
  assert.equal(familySlug("M PLUS 1p"), "m-plus-1p");
});
