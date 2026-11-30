// The rules for a business's own email server (docs/business-email.md
// part 2). No database or nodemailer here, so they can be tested on their own.

export type SmtpSecurity = "ssl" | "starttls" | "none";

/** The details Grid logs in to an email server with. */
export interface ConnectionDetails {
  host: string;
  port: number;
  security: SmtpSecurity;
  username: string;
  /** Encrypted. */
  passwordEnc: string | null;
  fromAddress: string;
}

/** A business's email settings as Grid keeps them. */
export interface BusinessEmailRow extends ConnectionDetails {
  enabled: boolean;
  fromName: string;
  verifiedAt: Date | null;
}

/**
 * True when anything Grid logs in or sends with has changed, so the details
 * have to be checked again before they're used. The From name can change
 * freely: it's only words on the email.
 */
export function connectionChanged(before: ConnectionDetails | null, after: ConnectionDetails): boolean {
  if (!before) return true;
  return (
    before.host !== after.host ||
    before.port !== after.port ||
    before.security !== after.security ||
    before.username !== after.username ||
    before.passwordEnc !== after.passwordEnc ||
    before.fromAddress.toLowerCase() !== after.fromAddress.toLowerCase()
  );
}

/** Enough filled in to try logging in. */
export function complete(details: ConnectionDetails): boolean {
  return !!details.host && !!details.fromAddress && details.port > 0;
}

/** The business's own server is used only when it's on, filled in and has worked with these details. */
export function inUse(row: BusinessEmailRow | null): boolean {
  return !!row && row.enabled && complete(row) && !!row.verifiedAt;
}

/** The From name: the one typed, else the business's name. */
export function fromNameFor(row: Pick<BusinessEmailRow, "fromName">, businessName: string): string {
  return row.fromName.trim() || businessName;
}

/** An email server's answer, short enough to show and keep. */
export function serverAnswer(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, " ").trim().slice(0, 300) || "No answer from the email server";
}
