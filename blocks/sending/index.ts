// Public API for the app (apps/web/src/lib/mail.ts).
export { businessEmailInUse, sendThroughBusiness } from "./service";
export { smtpTransport } from "./smtp";
export type { SmtpSecurity } from "./rules";
