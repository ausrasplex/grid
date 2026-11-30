// Connecting to an email server (SMTP). Used for the server's own email
// (apps/web/src/lib/mail.ts) and each business's, so there's one way to log in.

import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { decryptSecret } from "@grid/db";
import type { ConnectionDetails } from "./rules";

export function smtpTransport(details: Omit<ConnectionDetails, "fromAddress">): Transporter {
  return nodemailer.createTransport({
    host: details.host,
    port: details.port,
    secure: details.security === "ssl",
    requireTLS: details.security === "starttls",
    auth: details.username ? { user: details.username, pass: details.passwordEnc ? decryptSecret(details.passwordEnc) : "" } : undefined,
    connectionTimeout: 15_000,
  });
}
