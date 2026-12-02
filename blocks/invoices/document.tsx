// The tax invoice PDF (docs/invoices-block.md §3), drawn from the frozen
// snapshot only, in the same shell as quotes (logo, business details,
// accent colour). An Australian tax invoice needs the words "Tax invoice",
// the seller's name and ABN, the date, what was supplied, and the GST; the
// client's ABN goes on too when Grid knows it.

import type { Theme } from "@grid/block-templates";
import { DocShell } from "@grid/block-templates/document";
import { formatMoney, groupBySection } from "@grid/block-quotes/money";
import type { InvoiceSnapshot } from "./maths";

const qtyText = (quantity: number) => (Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(3).replace(/0+$/, ""));

export function InvoiceDocument({ theme, snapshot, draft }: { theme: Theme; snapshot: InvoiceSnapshot; draft: boolean }) {
  const money = (cents: number) => formatMoney(cents, snapshot.tax.currency, snapshot.tax.locale);
  const tax = snapshot.tax;
  const meta: [string, string][] = [
    ["Invoice no.", snapshot.number ?? (draft ? "Draft" : "—")],
    ["Date", snapshot.issueDate],
    ...(snapshot.dueDate ? ([["Due", snapshot.dueDate]] as [string, string][]) : []),
    ...(snapshot.jobNumber ? ([["Job no.", snapshot.jobNumber]] as [string, string][]) : []),
    ...(snapshot.quoteNumbers.length ? ([["Quote", snapshot.quoteNumbers.join(", ")]] as [string, string][]) : []),
  ];
  const client = snapshot.client;

  return (
    <DocShell theme={theme} title={snapshot.documentTitle} meta={meta} businessLines={[tax.registrationNumber ? `${tax.registrationLabel} ${tax.registrationNumber}` : null]} watermark={draft ? "DRAFT" : undefined}>
      <div className="two avoid">
        <div className="box">
          <div className="muted small">Bill to</div>
          {client ? (
            <>
              <div style={{ fontWeight: 700 }}>{client.businessName || client.name}</div>
              <div className="text small">
                {[
                  client.businessName && client.businessName !== client.name ? `Attn: ${client.name}` : null,
                  client.contactName && client.contactName !== client.name ? `Attn: ${client.contactName}` : null,
                  client.address,
                  client.email,
                  client.phone,
                  client.abn ? `${tax.registrationLabel} ${client.abn}` : null,
                ]
                  .filter(Boolean)
                  .join("\n")}
              </div>
            </>
          ) : (
            <div className="muted">—</div>
          )}
        </div>
        <div className="box">
          <div className="muted small">Job</div>
          <div style={{ fontWeight: 700 }}>{snapshot.title}</div>
          {snapshot.siteAddress && <div className="text small">{snapshot.siteAddress}</div>}
        </div>
      </div>

      <h2>Details</h2>
      <table>
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Qty</th>
            <th className="num">Unit price</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {groupBySection(snapshot.lines).map((group, index) => [
            group.section ? (
              <tr key={`s${index}`}>
                <td colSpan={4} style={{ fontWeight: 700, paddingTop: 12 }}>
                  {group.section}
                </td>
              </tr>
            ) : null,
            ...group.items.map(({ line, index: lineIndex }) => (
              <tr key={lineIndex} className="avoid">
                <td className="text">
                  {line.description}
                  {line.taxLabel && <span className="muted small"> · {line.taxLabel}</span>}
                </td>
                <td className="num">
                  {qtyText(line.qty)} {line.unit !== "each" ? line.unit : ""}
                </td>
                <td className="num">{money(line.unitCents)}</td>
                <td className="num">{money(line.amountCents)}</td>
              </tr>
            )),
          ])}
        </tbody>
      </table>

      <table className="totals avoid">
        <tbody>
          {!tax.pricesIncludeTax && (
            <tr>
              <td>Subtotal</td>
              <td className="num">{money(snapshot.totals.subtotalExCents)}</td>
            </tr>
          )}
          {snapshot.totals.taxByCode
            .filter((code) => code.rate > 0)
            .map((code) => (
              <tr key={code.label}>
                <td>
                  {tax.pricesIncludeTax ? `Includes ${code.label}` : code.label} ({Math.round(code.rate * 1000) / 10}%)
                </td>
                <td className="num">{money(code.taxCents)}</td>
              </tr>
            ))}
          <tr className="grand">
            <td>
              Total {tax.currency !== "AUD" ? tax.currency : ""} incl. {tax.taxName}
            </td>
            <td className="num">{money(snapshot.totals.totalCents)}</td>
          </tr>
        </tbody>
      </table>

      {snapshot.notes && (
        <>
          <h2>Notes</h2>
          <div className="text small">{snapshot.notes}</div>
        </>
      )}

      <div className="box avoid" style={{ marginTop: 20 }}>
        <div style={{ fontWeight: 700 }}>How to pay</div>
        <div className="text small">
          {snapshot.paymentDetails || `Contact ${theme.email || snapshot.preparedBy.email}${theme.phone ? ` or call ${theme.phone}` : ""}.`}
        </div>
        {snapshot.number && <div className="small" style={{ marginTop: 6 }}>Please use {snapshot.number} as the reference.</div>}
        {snapshot.dueDate && <div className="small muted">Due by {snapshot.dueDate}.</div>}
      </div>

      {snapshot.footerNote && <p className="text small muted" style={{ marginTop: 16 }}>{snapshot.footerNote}</p>}
    </DocShell>
  );
}

/** What a receipt shows beyond the invoice's own snapshot: what was paid, and when. */
export interface ReceiptDetails {
  /** "Receipt" (Settings › Invoicing). */
  title: string;
  /** The day it was paid in full (the last payment's day). */
  paidOn: string;
  paidCents: number;
  payments: { paidOn: string; method: string | null; reference: string | null; amountCents: number }[];
}

/**
 * The receipt PDF (docs/invoices-block.md §3a): proof the invoice is paid.
 * Same shell as the invoice, stamped PAID; it lists the payments and
 * repeats the invoice's total and GST, not its lines (those are on the invoice).
 */
export function ReceiptDocument({ theme, snapshot, receipt }: { theme: Theme; snapshot: InvoiceSnapshot; receipt: ReceiptDetails }) {
  const money = (cents: number) => formatMoney(cents, snapshot.tax.currency, snapshot.tax.locale);
  const tax = snapshot.tax;
  const meta: [string, string][] = [
    ["For invoice", snapshot.number ?? "—"],
    ["Paid", receipt.paidOn],
    ["Invoice date", snapshot.issueDate],
    ...(snapshot.jobNumber ? ([["Job no.", snapshot.jobNumber]] as [string, string][]) : []),
  ];
  const client = snapshot.client;
  const owingCents = Math.max(0, snapshot.totals.totalCents - receipt.paidCents);
  const taxTotalCents = snapshot.totals.taxByCode.filter((code) => code.rate > 0).reduce((total, code) => total + code.taxCents, 0);

  return (
    <DocShell theme={theme} title={receipt.title} meta={meta} businessLines={[tax.registrationNumber ? `${tax.registrationLabel} ${tax.registrationNumber}` : null]} watermark="PAID">
      <div className="two avoid">
        <div className="box">
          <div className="muted small">Received from</div>
          {client ? (
            <>
              <div style={{ fontWeight: 700 }}>{client.businessName || client.name}</div>
              <div className="text small">
                {[client.businessName && client.businessName !== client.name ? `Attn: ${client.name}` : null, client.address, client.abn ? `${tax.registrationLabel} ${client.abn}` : null]
                  .filter(Boolean)
                  .join("\n")}
              </div>
            </>
          ) : (
            <div className="muted">—</div>
          )}
        </div>
        <div className="box">
          <div className="muted small">Job</div>
          <div style={{ fontWeight: 700 }}>{snapshot.title}</div>
          {snapshot.siteAddress && <div className="text small">{snapshot.siteAddress}</div>}
        </div>
      </div>

      <h2>Payments</h2>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>How</th>
            <th>Reference</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {receipt.payments.map((payment, index) => (
            <tr key={index} className="avoid">
              <td>{payment.paidOn}</td>
              <td>{payment.method ?? ""}</td>
              <td>{payment.reference ?? ""}</td>
              <td className="num">{money(payment.amountCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="totals avoid">
        <tbody>
          <tr>
            <td>
              Invoice {snapshot.number ?? ""} total incl. {tax.taxName}
            </td>
            <td className="num">{money(snapshot.totals.totalCents)}</td>
          </tr>
          {taxTotalCents > 0 && (
            <tr>
              <td>Includes {tax.taxName}</td>
              <td className="num">{money(taxTotalCents)}</td>
            </tr>
          )}
          <tr>
            <td>Paid</td>
            <td className="num">{money(receipt.paidCents)}</td>
          </tr>
          <tr className="grand">
            <td>Still owing</td>
            <td className="num">{money(owingCents)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text small" style={{ marginTop: 20 }}>
        Thank you. Invoice {snapshot.number ?? ""} is paid in full.
      </p>
      {snapshot.footerNote && <p className="text small muted" style={{ marginTop: 8 }}>{snapshot.footerNote}</p>}
    </DocShell>
  );
}
