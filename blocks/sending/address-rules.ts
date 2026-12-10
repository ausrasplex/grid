// The rules for a business's own web address (docs/business-email.md "Web
// addresses"). No database or network here, so they can be tested on their own.

/** True when one of the TXT records found holds the token. DNS splits long records into pieces, so they're joined first. */
export function txtHoldsToken(records: string[][], token: string): boolean {
  return records.some((pieces) => pieces.join("").trim() === token);
}

/** What the screen shows for an address. */
export type AddressStatus = "in-use" | "waiting";

/** Plain words for why the reach check didn't pass. */
export function reachProblem(hostname: string, error: unknown): string {
  const code = (error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code ?? "";
  if ((error as Error)?.name === "TimeoutError" || code === "UND_ERR_CONNECT_TIMEOUT") return `${hostname} didn't answer in time. Check it's added to your Cloudflare Tunnel (or proxy) and pointing at Grid.`;
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return `${hostname} can't be found yet. Add its CNAME record, then give it a few minutes.`;
  if (code.startsWith("ERR_TLS") || code.includes("CERT")) return `${hostname} answered, but its security certificate isn't right yet. Give it a few minutes, then check again.`;
  return `Couldn't open ${hostname}. Check it's added to your Cloudflare Tunnel (or proxy) and pointing at Grid.`;
}
