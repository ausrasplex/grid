// The rules for tracking client emails (docs/business-email.md "Email
// tracking"). No database here, so they can be tested on their own.
//
// A tracked email goes out with two versions:
// - the plain text, exactly as the Block wrote it, links untouched;
// - an HTML version made from that text: the same words, each link going
//   through Grid first (so opening it is recorded), and a tiny invisible
//   picture that's recorded when the email is opened with pictures shown.

/** Ends a link would never really have, usually the end of a sentence. */
const TRAILING = /[.,;:!?)\]}'"]+$/;

/** The web links in an email's text, in order, each once. */
export function linksIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const link = match[0].replace(TRAILING, "");
    if (link.length > "https://".length && !found.includes(link)) found.push(link);
  }
  return found;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface TrackedAddresses {
  /** Where link number `index` (from `linksIn`) goes through Grid first. */
  linkAddress: (index: number) => string;
  /** The invisible picture's address. */
  pictureAddress: string;
}

/**
 * The HTML version of a tracked email: the text as it is (line breaks and
 * spacing kept, so a signing code still stands out), links clickable and
 * going through Grid, and the picture on the end.
 */
export function htmlFromText(text: string, addresses: TrackedAddresses): string {
  const links = linksIn(text);
  let body = "";
  let rest = text;
  // Walk the text, turning each link into an <a> and escaping everything else.
  for (;;) {
    let nextIndex = -1;
    let nextLink = "";
    for (const link of links) {
      const position = rest.indexOf(link);
      if (position !== -1 && (nextIndex === -1 || position < nextIndex || (position === nextIndex && link.length > nextLink.length))) {
        nextIndex = position;
        nextLink = link;
      }
    }
    if (nextIndex === -1) break;
    body += escapeHtml(rest.slice(0, nextIndex));
    const address = addresses.linkAddress(links.indexOf(nextLink));
    body += `<a href="${escapeHtml(address)}" style="color:#1a5fb4">${escapeHtml(nextLink)}</a>`;
    rest = rest.slice(nextIndex + nextLink.length);
  }
  body += escapeHtml(rest);
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>` +
    `<body style="margin:0;padding:0">` +
    `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2328;max-width:640px;padding:16px;white-space:pre-wrap;word-wrap:break-word">${body}</div>` +
    `<img src="${escapeHtml(addresses.pictureAddress)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` +
    `</body></html>`
  );
}

/** How long the same device opening the same email again counts as the same open. */
export const REPEAT_MINUTES = 10;

/** True when an open is the same device again within REPEAT_MINUTES, so it isn't counted twice. */
export function isRepeat(last: { at: Date; ip: string | null; userAgent: string | null } | null, now: { at: Date; ip: string | null; userAgent: string | null }): boolean {
  if (!last) return false;
  return last.ip === now.ip && last.userAgent === now.userAgent && now.at.getTime() - last.at.getTime() < REPEAT_MINUTES * 60_000;
}

/** Only real web links are ever opened from a tracked link: never anything else that ended up stored. */
export function safeLink(link: unknown): string | null {
  if (typeof link !== "string") return null;
  try {
    const url = new URL(link);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** A transparent 1×1 GIF: the picture in every tracked email. */
export const PICTURE = Uint8Array.from(Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"));
