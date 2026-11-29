// The quote document type's placeholders and their values, worked out from
// the frozen snapshot (never live data), so a sent quote always reads the same.

import type { PlaceholderDef, PlaceholderValue, PlaceholderValues } from "@grid/block-templates/types";
import { formatMoney } from "../money.ts";
import { estimateRange, totalsFor, type QuoteSnapshot } from "../snapshot.ts";
import type { Acceptance } from "../document";
import type { CertificateInfo } from "@grid/block-signatures";

/** What a quote's template draws from. */
export interface QuoteDocData {
  snapshot: QuoteSnapshot;
  /** A draft preview: DRAFT across the page. */
  draft: boolean;
  /** Filled in once signed online. */
  accepted?: Acceptance;
  certificate?: CertificateInfo;
  /** The business's email from Branding (for "how to accept"). */
  businessEmail?: string | null;
  businessPhone?: string | null;
}

export const QUOTE_PLACEHOLDERS: PlaceholderDef[] = [
  { name: "document_title", group: "Quote", description: "Quote, or what Settings › Tax & currency calls it (· Accepted once signed)", kind: "text", sample: "Quote" },
  { name: "document_name", group: "Quote", description: "Quote, or what Settings › Tax & currency calls it (never with · Accepted)", kind: "text", sample: "Quote" },
  { name: "quote_number", group: "Quote", description: "The quote number", kind: "text", sample: "Q-1001" },
  { name: "quote_revision", group: "Quote", description: "The revision letter (empty on a draft)", kind: "text", sample: "A" },
  { name: "quote_reference", group: "Quote", description: "Number and revision: Q-1001 Rev A", kind: "text", sample: "Q-1001 Rev A" },
  { name: "quote_title", group: "Quote", description: "What the quote is for", kind: "text", sample: "Switchboard upgrade" },
  { name: "quote_date", group: "Quote", description: "The day it was sent", kind: "date", sample: "29 Nov 2026" },
  { name: "quote_valid_until", group: "Quote", description: "Valid until", kind: "date", sample: "29 Dec 2026" },
  { name: "quote_site_address", group: "Quote", description: "Where the work is", kind: "text", sample: "12 Smith St, Brunswick VIC 3056" },
  { name: "quote_intro", group: "Quote", description: "The quote's introduction", kind: "text", sample: "Thanks for having us out." },
  { name: "quote_terms", group: "Quote", description: "The quote's Terms box", kind: "text", sample: "50% deposit to book." },
  { name: "quote_subtotal", group: "Money", description: "Subtotal before tax", kind: "money", sample: "$4,000.00" },
  { name: "quote_discount", group: "Money", description: "Discount (none yet)", kind: "money", sample: "" },
  { name: "quote_tax_total", group: "Money", description: "Tax", kind: "money", sample: "$400.00" },
  { name: "quote_total", group: "Money", description: "Total including tax (with chosen extras once accepted)", kind: "money", sample: "$4,400.00" },
  { name: "quote_options_total", group: "Money", description: "All the optional extras added up", kind: "money", sample: "$650.00" },
  { name: "tax_name", group: "Money", description: "GST, VAT…", kind: "text", sample: "GST" },
  { name: "currency", group: "Money", description: "AUD", kind: "text", sample: "AUD" },
  { name: "quote_lines_heading", group: "Quote", description: "Pricing, or Scope for a lump sum quote", kind: "text", sample: "Pricing" },
  { name: "quote_accept_instructions", group: "Quote", description: "How to accept: the link, reply or call", kind: "text", sample: "Use the link in the email to accept and sign online, or reply to office@sparks.com.au quoting Q-1001." },
  { name: "client_name", group: "Client", description: "Who it's for", kind: "text", sample: "Sam Lee" },
  { name: "client_first_name", group: "Client", description: "Their first name", kind: "text", sample: "Sam" },
  { name: "client_contact_name", group: "Client", description: "The person to ask for", kind: "text", sample: "Sam Lee" },
  { name: "client_role", group: "Client", description: "Their role at their business", kind: "text", sample: "Project Manager" },
  { name: "client_business_name", group: "Client", description: "Their business", kind: "text", sample: "Lee Builders" },
  { name: "client_email", group: "Client", description: "Their email", kind: "text", sample: "sam@leebuilders.com.au" },
  { name: "client_phone", group: "Client", description: "Their phone", kind: "text", sample: "0411 222 333" },
  { name: "client_address", group: "Client", description: "Their address", kind: "text", sample: "4 High St, Northcote VIC 3070" },
  { name: "client_abn", group: "Client", description: "Their ABN", kind: "text", sample: "98 765 432 109" },
  { name: "project_name", group: "Job", description: "The job (the quote's title)", kind: "text", sample: "Switchboard upgrade" },
  { name: "project_address", group: "Job", description: "The job's address", kind: "text", sample: "12 Smith St, Brunswick VIC 3056" },
  { name: "builder_name", group: "Job", description: "The builder (later, with the contract chain)", kind: "text", sample: "" },
  { name: "prepared_by_name", group: "People", description: "Who sent it", kind: "text", sample: "Jamie Spark" },
  { name: "prepared_by_email", group: "People", description: "Their email", kind: "text", sample: "jamie@sparks.com.au" },
  { name: "prepared_by_phone", group: "People", description: "Their phone (later)", kind: "text", sample: "" },
  { name: "approved_by_name", group: "People", description: "Who approved it (later, with reviews)", kind: "text", sample: "" },
  { name: "quote_terms_file_name", group: "Quote", description: "The Terms & conditions file's name (empty when there's none)", kind: "text", sample: "Homeowner T&C" },
  { name: "quote_terms_file_where", group: "Quote", description: "Where the T&C are: \"on the pages after this quote\" or \"in a separate file\"", kind: "text", sample: "on the pages after this quote" },
  { name: "estimate_range", group: "Quote", description: "An estimate's total as a range: \"$6,300 – $7,700\" (empty on quotes and on estimates with one total)", kind: "text", sample: "$6,300.00 – $7,700.00" },
  { name: "signed_by_name", group: "Acceptance", description: "Who signed it online", kind: "text", sample: "Sam Lee" },
  { name: "signed_date", group: "Acceptance", description: "When it was signed", kind: "date", sample: "1 Dec 2026" },
];

/** "29 Nov 2026" as a date filters can format, or as it is. */
function dateValue(text: string): PlaceholderValue {
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? text : { kind: "date", iso: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).toISOString() };
}

export function quoteValues(data: QuoteDocData): PlaceholderValues {
  const { snapshot, accepted } = data;
  const tax = snapshot.tax;
  const totals = accepted ? totalsFor(snapshot, accepted.chosen) : snapshot.totals;
  const money = (cents: number): PlaceholderValue => ({ kind: "money", cents, currency: tax.currency, locale: tax.locale });
  const client = snapshot.client;
  const contact = client?.contactName || client?.name || null;
  const email = data.businessEmail || snapshot.preparedBy.email;
  const instructions = snapshot.estimate
    ? `This is an estimate, not a fixed price: our best guess from what we know now. The final price can change once the work is better known. ` +
      `When you'd like to go ahead, reply to ${email} quoting ${snapshot.number}${data.businessPhone ? ` or call ${data.businessPhone}` : ""} and we'll send you a quote with a fixed price before any work starts.`
    :
    `${snapshot.acceptOnline ? "Use the link in the email to accept and sign online, or reply" : "Reply"} to ${email} quoting ${snapshot.number}` +
    `${data.businessPhone ? ` or call ${data.businessPhone}` : ""}. This ${tax.documentTitle.toLowerCase()} is valid until ${snapshot.validUntil}.`;
  return {
    document_title: accepted ? `${tax.documentTitle} · Accepted` : tax.documentTitle,
    document_name: tax.documentTitle,
    quote_number: snapshot.number,
    quote_revision: snapshot.revision,
    quote_reference: snapshot.revision ? `${snapshot.number} Rev ${snapshot.revision}` : snapshot.number,
    quote_title: snapshot.title,
    quote_date: dateValue(snapshot.date),
    quote_valid_until: dateValue(snapshot.validUntil),
    quote_site_address: snapshot.siteAddress,
    quote_intro: snapshot.intro,
    quote_terms: snapshot.terms,
    quote_subtotal: money(totals.subtotalExCents),
    quote_discount: null,
    quote_tax_total: money(totals.taxCents),
    quote_total: money(totals.totalCents),
    estimate_range: snapshot.estimate?.rangePct ? `${estimateMoney(totals.totalCents, snapshot.estimate.rangePct, tax.currency, tax.locale)}` : null,
    quote_options_total: snapshot.totals.optionsIncCents ? money(snapshot.totals.optionsIncCents) : null,
    tax_name: tax.taxName,
    currency: tax.currency,
    quote_lines_heading: snapshot.clientView === "LUMP" ? "Scope" : "Pricing",
    quote_accept_instructions: instructions,
    client_name: client?.name ?? null,
    client_first_name: contact ? contact.split(/\s+/)[0]! : null,
    client_contact_name: contact,
    client_role: client?.role ?? null,
    client_business_name: client?.businessName ?? null,
    client_email: client?.email ?? null,
    client_phone: client?.phone ?? null,
    client_address: client?.address ?? null,
    client_abn: client?.abn ?? null,
    project_name: snapshot.title,
    project_address: snapshot.siteAddress,
    builder_name: null,
    prepared_by_name: snapshot.preparedBy.name,
    prepared_by_email: snapshot.preparedBy.email,
    prepared_by_phone: null,
    approved_by_name: null,
    quote_terms_file_name: snapshot.termsFile?.name ?? null,
    quote_terms_file_where: snapshot.termsFile ? (snapshot.termsFile.placement === "END" ? "on the pages after this quote" : "in a separate file") : null,
    signed_by_name: accepted?.signerName ?? null,
    signed_date: accepted ? { kind: "date", iso: new Date(accepted.signedAt).toISOString() } : null,
    // The business's number as the quote was sent (Settings › Tax & currency's label).
    company_abn: tax.registrationNumber,
    company_registration_label: tax.registrationLabel,
    company_registration: tax.registrationNumber ? `${tax.registrationLabel} ${tax.registrationNumber}` : null,
  };
}

export const moneyFor = (snapshot: QuoteSnapshot) => (cents: number) => formatMoney(cents, snapshot.tax.currency, snapshot.tax.locale);

/** "$6,300.00 – $7,700.00": an Estimate's total ± its range. */
function estimateMoney(totalCents: number, rangePct: number, currency: string, locale: string) {
  const { lowCents, highCents } = estimateRange(totalCents, rangePct);
  return `${formatMoney(lowCents, currency, locale)} – ${formatMoney(highCents, currency, locale)}`;
}
