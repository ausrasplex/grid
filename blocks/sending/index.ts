// Public API for the app (apps/web/src/lib/mail.ts) and for Blocks that
// show tracked client emails (quotes, invoices).
export { businessEmailInUse, sendThroughBusiness } from "./service";
export { smtpTransport } from "./smtp";
export { prepareTrackedEmail, emailTrail, type TrackedEmailView } from "./tracking";
export type { SmtpSecurity } from "./rules";
