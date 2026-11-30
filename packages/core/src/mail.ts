// Working out the From and Reply-To of an email a business sends through the
// server's email (business email & web address plan, part 1). Kept free of
// nodemailer and the database so it can be tested on its own.

/** The server's From, as set in Settings › Email. */
export interface ServerFrom {
  fromName: string;
  fromAddress: string;
}

/** The business an email is from: its name, and its email from Branding (if any). */
export interface BusinessFrom {
  name: string;
  email: string | null;
}

/** `"Name" <address>`, or just the address when there's no name. Quotes in the name are dropped. */
export function fromHeader(name: string, address: string): string {
  const cleanName = name.replace(/["\r\n]/g, "").trim();
  return cleanName ? `"${cleanName}" <${address}>` : address;
}

/**
 * The headers for an email sent through the server's email:
 * - from Grid itself: the server's own From, replies as the email asked.
 * - from a business: "Sparky Co via Grid" at the server's address, so the
 *   client knows who it's from without the business pretending to own the
 *   server's address. Replies go where the email asked (usually the person
 *   who sent the quote), else the business's email, so they never land in
 *   the server's inbox.
 */
export function serverSenderHeaders(server: ServerFrom, business: BusinessFrom | null, replyTo?: string): { from: string; replyTo?: string } {
  if (!business) return { from: fromHeader(server.fromName, server.fromAddress), replyTo };
  const via = server.fromName.trim() || "Grid";
  const name = business.name.trim() ? `${business.name.trim()} via ${via}` : via;
  return { from: fromHeader(name, server.fromAddress), replyTo: replyTo || business.email || undefined };
}
