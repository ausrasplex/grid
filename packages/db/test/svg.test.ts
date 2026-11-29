import { test } from "node:test";
import assert from "node:assert/strict";
import { isSvg, svgProblem } from "../src/svg.ts";

const wave = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><defs><linearGradient id="g"><stop offset="0" stop-color="#0ea5e9"/></linearGradient></defs><path d="M0 0H100V12C75 20 25 4 0 14Z" fill="url(#g)"/><use href="#g"/></svg>';

test("an SVG is known by its start, not its name", () => {
  assert.equal(isSvg(Buffer.from(wave)), true);
  assert.equal(isSvg(Buffer.from('﻿  <svg xmlns="http://www.w3.org/2000/svg"></svg>')), true);
  assert.equal(isSvg(Buffer.from("<!-- made in Figma -->\n<svg width=\"10\"></svg>")), true);
  assert.equal(isSvg(Buffer.from("<html><body>hi</body></html>")), false);
  assert.equal(isSvg(Buffer.from([0x89, 0x50, 0x4e, 0x47])), false);
});

test("plain drawings with gradients and their own links are fine", () => {
  assert.equal(svgProblem(wave), null);
  assert.equal(svgProblem('<svg><image href="data:image/png;base64,iVBORw0KGgo="/></svg>'), null);
});

test("anything that could run or reach out is turned away", () => {
  assert.match(svgProblem('<svg><script>alert(1)</script></svg>')!, /script/);
  assert.match(svgProblem('<svg onload="alert(1)"></svg>')!, /event handlers/);
  assert.match(svgProblem('<svg><a href="javascript:alert(1)"><path/></a></svg>')!, /script link/);
  assert.match(svgProblem('<svg><image href="https://example.com/x.png"/></svg>')!, /links to another file/);
  assert.match(svgProblem('<svg><image xlink:href="file:///etc/passwd"/></svg>')!, /links to another file/);
  assert.match(svgProblem('<svg><foreignObject><div/></foreignObject></svg>')!, /foreignObject/);
  assert.match(svgProblem('<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>')!, /DOCTYPE/);
  assert.match(svgProblem('<svg><style>@import url(https://x.com/a.css);</style></svg>')!, /another file/);
  assert.match(svgProblem('<svg><path style="fill:url(https://x.com/a.svg#p)"/></svg>')!, /another file/);
});
