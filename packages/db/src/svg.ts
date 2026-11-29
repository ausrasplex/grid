// SVG pictures (docs/templates-block.md "Page art"): waves and shapes from a
// website's design, uploaded for document templates. An SVG is a little
// program as much as a picture, so only plain drawings are taken: no
// scripts, no event handlers, no links to anything outside the file, no
// DOCTYPE or entities. One that has any of those is turned away with the
// reason, rather than quietly changed.
//
// They're only ever shown as pictures (an <img>, or Chromium drawing a PDF
// with JavaScript off and no network), and /api/files serves them with a
// Content-Security-Policy that stops anything in them running.

/** True for an SVG (by its first bytes: an XML declaration, a comment or <svg). */
export function isSvg(data: Buffer): boolean {
  const start = data.subarray(0, 1024).toString("utf8").replace(/^﻿/, "").trimStart();
  if (!/^<(\?xml|!--|svg[\s>])/i.test(start)) return false;
  return /<svg[\s>]/i.test(data.subarray(0, 64 * 1024).toString("utf8"));
}

/** Why an SVG can't be used, or null when it's a plain drawing. */
export function svgProblem(text: string): string | null {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return "it has a DOCTYPE or entities in it";
  if (/<script[\s>/]/i.test(text)) return "it has a script in it";
  if (/<foreignObject[\s>/]/i.test(text)) return "it has web page content (foreignObject) in it";
  if (/<(iframe|embed|object|audio|video|animate|set|handler|listener)[\s>/]/i.test(text)) return "it has animation or embedded content in it";
  if (/\son[a-z]+\s*=/i.test(text)) return "it has event handlers (onload…) in it";
  if (/javascript:|vbscript:/i.test(text)) return "it has a script link in it";
  if (/@import/i.test(text)) return "its styles load another file";
  // Links only to its own parts (#id) or pictures inside it (data:image/…).
  for (const match of text.matchAll(/(?:xlink:)?href\s*=\s*(["'])(.*?)\1/gi)) {
    const target = match[2]!.trim();
    if (!target.startsWith("#") && !/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(target)) return "it links to another file";
  }
  for (const match of text.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)) {
    const target = match[2]!.trim();
    if (!target.startsWith("#") && !/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(target)) return "its styles load another file";
  }
  return null;
}

/** Headers for serving an SVG so nothing in it can run, even opened on its own. */
export const SVG_HEADERS = {
  "content-security-policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
  "x-content-type-options": "nosniff",
};
