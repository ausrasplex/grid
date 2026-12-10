// The addresses Grid puts in links (docs/deployment-modes.md,
// docs/business-email.md "Web addresses"):
//
// - The app address (BETTER_AUTH_URL): where people sign in. Links for the
//   business's own team ("Open the quote") and OAuth sign-in returns.
// - A business's own web address (e.g. app.sparkyco.com.au), once it's
//   checked: its team signs in there, and team links for that business use
//   it (appUrlFor() in business-addresses.ts).
// - The public address (PUBLIC_LINK_BASE, else the app address): pages for
//   people without Grid (quote signing, handover links, /verify, /go codes,
//   webhooks). Must be reachable from the internet.
//
// Every link Grid builds comes through here or business-addresses.ts.

/** The address without a slash on the end, or "" when it isn't set. */
function trimmed(address: string | undefined): string {
  return (address || "").trim().replace(/\/+$/, "");
}

/** This server's app address, where people sign in. */
export function appAddress(): string {
  return trimmed(process.env.BETTER_AUTH_URL);
}

/** This server's public address for people without Grid. */
export function publicAddress(): string {
  return trimmed(process.env.PUBLIC_LINK_BASE) || appAddress();
}

/** A link to a page of the app, e.g. appUrl("/wallet"). */
export function appUrl(path: string): string {
  return `${appAddress()}${path}`;
}

/** A public link, e.g. publicUrl("/q/<token>"). */
export function publicUrl(path: string): string {
  return `${publicAddress()}${path}`;
}

// ─── Business web addresses ─────────────────────────────────────────────

/** The host part (name and port) of an address, lower case: "app.sparkyco.com.au". "" when there isn't one. */
export function hostOf(address: string | null | undefined): string {
  const text = (address || "").trim().toLowerCase();
  if (!text) return "";
  try {
    return new URL(text.includes("://") ? text : `https://${text}`).host;
  } catch {
    return "";
  }
}

/** This server's own sign-in host (from BETTER_AUTH_URL), e.g. "grid.example.com.au" or "192.168.1.20:3000". */
export function serverHost(): string {
  return hostOf(appAddress());
}

/**
 * http or https for business addresses. They're public names behind a
 * Cloudflare Tunnel, so https, unless the server itself runs on plain http
 * (trying Grid out at home, or development).
 */
export function addressProtocol(): "http" | "https" {
  return appAddress().startsWith("http://") ? "http" : "https";
}

/** The full address for a business's host: "https://app.sparkyco.com.au". */
export function addressOrigin(hostname: string): string {
  return `${addressProtocol()}://${hostname}`;
}

/**
 * Tidies what an Owner typed into a hostname, or returns why it won't work.
 * Takes "https://App.SparkyCo.com.au/" as well as "app.sparkyco.com.au".
 */
export function checkHostname(typed: string): { hostname: string } | { problem: string } {
  const text = typed.trim().toLowerCase();
  if (!text) return { problem: "Type the web address, e.g. app.yourbusiness.com.au" };
  if (/\s/.test(text)) return { problem: "Web addresses can't have spaces" };
  let url: URL;
  try {
    url = new URL(text.includes("://") ? text : `https://${text}`);
  } catch {
    return { problem: "That doesn't look like a web address. Try app.yourbusiness.com.au" };
  }
  if (url.pathname !== "/" || url.search || url.hash || url.username) return { problem: "Just the address, without anything after it (no / or ?)" };
  const name = url.hostname;
  if (/^[\d.]+$/.test(name) || name.includes(":") || name.startsWith("[")) return { problem: "Use a name like app.yourbusiness.com.au, not an IP address" };
  const labels = name.split(".");
  if (labels.length < 2 || labels.some((label) => !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label))) {
    return { problem: "That doesn't look like a web address. Try app.yourbusiness.com.au" };
  }
  const hostname = url.host; // keeps a port, for trying it out at home
  if (hostname === serverHost() || hostname === hostOf(publicAddress())) return { problem: "That's this server's own address. Use one for your business." };
  return { hostname };
}

/** The DNS TXT record that proves a business controls the address. */
export function verifyRecordName(hostname: string): string {
  return `_grid-verify.${hostname.replace(/:\d+$/, "")}`;
}
