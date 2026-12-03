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

