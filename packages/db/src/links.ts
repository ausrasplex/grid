// The two addresses Grid puts in links (docs/deployment-modes.md):
//
// - The app address (BETTER_AUTH_URL): where people sign in. Links for the
//   business's own team ("Open the quote") and OAuth sign-in returns.
// - The public address (PUBLIC_LINK_BASE, else the app address): pages for
//   people without Grid (quote signing, handover links, /verify, /go codes,
//   webhooks). Must be reachable from the internet.
//
// Every link Grid builds comes through here, so a business's own web address
// (business email & web address plan, part 3) only needs adding in one place.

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
