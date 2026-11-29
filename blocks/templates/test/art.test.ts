import { test } from "node:test";
import assert from "node:assert/strict";
import { artOnPage, artPageHtml, artStyle, cleanArt, fitSvg, marginsWithArt, newArt, pageSizeMm, shapeDataUrl } from "../art.ts";

test("art is checked: unknown choices fall back, sizes stay in range, pictures need a real id", () => {
  const [art] = cleanArt([{ id: "a", kind: "picture", image: "../../etc/passwd", place: "sideways", pages: "first", size: 9999, opacity: 0, layer: "front", colour: "red" }]);
  assert.equal(art!.image, "");
  assert.equal(art!.place, "top");
  assert.equal(art!.pages, "first");
  assert.equal(art!.size, 150);
  assert.equal(art!.opacity, 10);
  assert.equal(art!.layer, "front");
  assert.equal(art!.colour, "theme:accent");
  assert.equal(cleanArt([{ kind: "picture", image: "logo" }])[0]!.image, "logo");
  assert.equal(cleanArt(Array.from({ length: 20 }, () => ({}))).length, 8);
  assert.deepEqual(cleanArt("nonsense"), []);
});

test("which pages art goes on", () => {
  const pages = (rule: string, count: number) => Array.from({ length: count }, (_, index) => artOnPage({ pages: rule }, index, count));
  assert.deepEqual(pages("all", 3), [true, true, true]);
  assert.deepEqual(pages("first", 3), [true, false, false]);
  assert.deepEqual(pages("notFirst", 3), [false, true, true]);
  assert.deepEqual(pages("last", 3), [false, false, true]);
  assert.deepEqual(pages("last", 1), [true]);
});

test("art that keeps text clear makes its margin deeper", () => {
  const art = [newArt("top", { size: 30 }), newArt("bottom", { place: "bottom", size: 10 }), newArt("loose", { place: "left", size: 50, keepClear: false })];
  assert.deepEqual(marginsWithArt([16, 14, 18, 14], art), [34, 14, 18, 14]);
  assert.deepEqual(marginsWithArt([16, 14, 18, 14], []), [16, 14, 18, 14]);
});

test("paper sizes the way up they're printed", () => {
  assert.deepEqual(pageSizeMm("A4", "portrait"), { width: 210, height: 297 });
  assert.deepEqual(pageSizeMm("A4", "landscape"), { width: 297, height: 210 });
  assert.deepEqual(pageSizeMm("Letter", "portrait"), { width: 215.9, height: 279.4 });
});

test("shapes hang off their own edge, in the colours given", () => {
  const svg = (place: string) => Buffer.from(shapeDataUrl("waves", place, "#0ea5e9", "#e0f2fe").split(",")[1]!, "base64").toString("utf8");
  assert.match(svg("top"), /viewBox="0 0 1000 100"/);
  assert.match(svg("top"), /fill="#e0f2fe".*fill="#0ea5e9"/);
  assert.match(svg("top"), /^<svg[^>]*preserveAspectRatio="none"/);
  // Top starts at the top-left corner; bottom at the bottom-left.
  assert.match(svg("top"), /d="M0 0 L1000 0/);
  assert.match(svg("bottom"), /d="M0 100 L1000 100/);
  assert.match(svg("left"), /viewBox="0 0 100 1000".*d="M0 0 L0 1000/);
  assert.match(svg("right"), /d="M100 0 L100 1000/);
});

test("the art page is a see-through page the size of the paper", () => {
  const drawn = { id: "a", src: "data:image/svg+xml;base64,PHN2Zy8+", place: "bottom", pages: "all", size: 20, fit: "stretch", flip: "horizontal", opacity: 50, layer: "behind" };
  assert.match(artStyle(drawn), /bottom:0;left:0;width:100%;height:20mm;object-fit:fill;.*transform:scaleX\(-1\);opacity:0.5/);
  const html = artPageHtml([drawn], { width: 210, height: 297 });
  assert.match(html, /@page\{size:210mm 297mm;margin:0\}/);
  assert.match(html, /background:transparent/);
  assert.equal((html.match(/<img /g) ?? []).length, 1);
});

test("an uploaded SVG is made to stretch, fill or fit its box", () => {
  const url = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const read = (dataUrl: string) => Buffer.from(dataUrl.split(",")[1]!, "base64").toString("utf8");
  const wave = url('<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="320" viewBox="0 0 1440 320" preserveAspectRatio="xMidYMid"><path d="M0 0"/></svg>');
  assert.equal(read(fitSvg(wave, "stretch", "top")), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 320" preserveAspectRatio="none" width="100%" height="100%"><path d="M0 0"/></svg>');
  assert.match(read(fitSvg(wave, "cover", "bottom")), /preserveAspectRatio="xMidYMax slice"/);
  assert.match(read(fitSvg(wave, "contain", "left")), /preserveAspectRatio="xMinYMid meet"/);
  assert.equal(fitSvg("data:image/png;base64,AAAA", "stretch", "top"), "data:image/png;base64,AAAA");
});
