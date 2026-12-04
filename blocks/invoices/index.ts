// Public API for blocks that depend on "invoices" (xero). No person on a
// screen behind these: they take the business's id.
export {
  applyExternalState,
  externalCreated,
  externalSent,
  invoiceByExternalId,
  invoicesToCheck,
  invoiceToSend,
  setExternalError,
  setExternalUrl,
  voidedInvoice,
  externalOf,
  type InvoiceToSend,
} from "./service";

/** Event payloads. */
export interface InvoiceEvent {
  invoiceId: string;
}
/** "invoices.approved". */
export interface InvoiceApprovedEvent extends InvoiceEvent {
  sendWith: "GRID" | "XERO" | "GRID_COPY_XERO";
  how: "email" | "manual";
}
