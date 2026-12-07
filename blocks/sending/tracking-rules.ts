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

const unescapeHtml = (value: string) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const HREF = /href="(https?:\/\/[^"]+)"/g;
const PICTURE_TAG = (address: string) => `<img src="${escapeHtml(address)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">`;

/** The web links in an email's own HTML (an email drawn from a template), in order, each once. */
export function linksInHtml(html: string): string[] {
  const found: string[] = [];
  for (const match of html.matchAll(HREF)) {
    const link = unescapeHtml(match[1]!);
    if (!found.includes(link)) found.push(link);
  }
  return found;
}

/** Links from the text first, then any only the HTML has. */
export function allLinks(text: string, html: string | undefined): string[] {
  const links = linksIn(text);
  for (const link of html ? linksInHtml(html) : []) if (!links.includes(link)) links.push(link);
  return links;
}

/**
 * A tracked email that already has HTML (drawn from the business's email
 * template, docs/templates-block.md "Email templates"): each web link in it
 * goes through Grid first, and the picture goes on the end. `links` is the
 * list stored with the email (allLinks), so the numbers match.
 */
export function trackHtml(html: string, links: string[], addresses: TrackedAddresses): string {
  const tracked = html.replace(HREF, (whole, raw: string) => {
    const index = links.indexOf(unescapeHtml(raw));
    return index === -1 ? whole : `href="${escapeHtml(addresses.linkAddress(index))}"`;
  });
  const picture = PICTURE_TAG(addresses.pictureAddress);
  return /<\/body>/i.test(tracked) ? tracked.replace(/<\/body>/i, `${picture}</body>`) : tracked + picture;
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

// ── Link checkers ───────────────────────────────────────────────────────────
// Work email systems (Microsoft's Safe Links, Mimecast, Proofpoint…) open
// links themselves to check them, before the client ever sees the email.
// Grid keeps those visits but marks them, so they don't count as Viewed.

/** How soon after sending a click looks like a checker rather than the client. */
export const CHECKER_SECONDS = 60;

/** Devices that aren't a person's browser: scripts, crawlers, previewers. */
const NOT_A_BROWSER = /bot|crawl|spider|slurp|preview|scan|check|python|curl|wget|java\/|go-http|okhttp|axios|node-fetch|headless|phantom|libwww|httpclient|monitor|proofpoint|mimecast|barracuda|safelinks/i;

/** Networks (by the address's reverse DNS name) that belong to email checkers, not clients. */
const CHECKER_NETWORKS: { pattern: RegExp; name: string }[] = [
  { pattern: /(\.|^)protection\.outlook\.com$|(\.|^)outlook\.com$|(\.|^)microsoft\.com$|(\.|^)msn\.com$/i, name: "Microsoft" },
  { pattern: /(\.|^)google\.com$|(\.|^)googlebot\.com$|(\.|^)googleusercontent\.com$/i, name: "Google" },
  { pattern: /(\.|^)mimecast\.com$/i, name: "Mimecast" },
  { pattern: /(\.|^)pphosted\.com$|(\.|^)proofpoint\.com$/i, name: "Proofpoint" },
  { pattern: /(\.|^)barracudanetworks\.com$|(\.|^)barracuda\.com$/i, name: "Barracuda" },
  { pattern: /(\.|^)messagelabs\.com$|(\.|^)symantec\.com$/i, name: "Symantec" },
  { pattern: /(\.|^)amazonaws\.com$/i, name: "Amazon servers" },
];

/** Which checker network a reverse DNS name belongs to, if any. */
export function checkerNetwork(hostname: string | null): string | null {
  if (!hostname) return null;
  const name = hostname.replace(/\.$/, "");
  return CHECKER_NETWORKS.find((network) => network.pattern.test(name))?.name ?? null;
}

export interface ClickFacts {
  at: Date;
  sentAt: Date;
  userAgent: string | null;
  /** The address's reverse DNS name, when it has one. */
  hostname: string | null;
  /** When other links in the same email were last clicked (not this one). */
  otherLinkClicks: Date[];
}

/**
 * Why a link click looks like an email system checking it, or null when it
 * looks like the client. The reason is shown next to the click.
 */
export function checkerReason(click: ClickFacts): string | null {
  if (!click.userAgent || NOT_A_BROWSER.test(click.userAgent)) return "Not a normal phone or computer browser";
  const network = checkerNetwork(click.hostname);
  if (network) return `From ${network}'s network, not the client's`;
  const secondsAfterSending = (click.at.getTime() - click.sentAt.getTime()) / 1000;
  if (secondsAfterSending < CHECKER_SECONDS) return "Clicked within a minute of sending";
  if (click.otherLinkClicks.some((other) => Math.abs(other.getTime() - click.at.getTime()) < 2000)) return "Every link clicked at once";
  return null;
}
