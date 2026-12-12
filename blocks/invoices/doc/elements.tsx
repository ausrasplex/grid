// Elements only invoices and receipts have (docs/invoices-block.md §3b): the
// client and job boxes, line items, totals, notes and How to pay on an
// invoice; payments and the paid totals on a receipt. Drawn from the
// frozen snapshot, never live data.

import type { Choice, ElementDef } from "@grid/block-templates/types";
import { groupBySection } from "@grid/block-quotes/money";
import { moneyFor, taxCharged, type InvoiceDocData, type ReceiptDocData } from "./values";
import type { InvoiceSnapshot } from "../maths";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));
const ALL_STYLE = ["colours", "spacing", "border", "size", "alignment", "shadow", "text"] as const;

const qtyText = (quantity: number) => (Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(3).replace(/0+$/, ""));

/** Both document types carry the invoice's snapshot. */
type WithSnapshot = { snapshot: InvoiceSnapshot };

const TABLE_LOOK = [
  { key: "headerStyle", label: "Heading row", kind: "select" as const, choices: choices(["filled", "Filled with colour"], ["plain", "Plain with a line"]), default: "filled" },
  { key: "rows", label: "Rows", kind: "select" as const, choices: choices(["lines", "Lines between"], ["striped", "Striped"], ["grid", "Boxes"], ["none", "No lines"]), default: "lines" },
];
const tableClass = (options: Record<string, unknown>) =>
  [options.headerStyle === "plain" ? "plain" : "", options.rows === "striped" ? "striped" : options.rows === "grid" ? "grid-lines" : options.rows === "none" ? "no-lines" : ""].filter(Boolean).join(" ") || undefined;

const TOTALS_LOOK = [
  { key: "highlight", label: "Last line", kind: "select" as const, choices: choices(["line", "Bold with a line above"], ["band", "In a coloured band"], ["large", "Extra large"]), default: "line" },
  { key: "tableWidth", label: "Width", kind: "select" as const, choices: choices(["46", "Narrow, on the right"], ["60", "Wider, on the right"], ["100", "Full width"]), default: "46" },
];

/** A right-hand totals table: plain rows, then the last one stands out. */
function TotalsTable({ rows, last, options, accent }: { rows: [string, string][]; last: [string, string]; options: Record<string, unknown>; accent: string | undefined }) {
  const plain = { border: "none", padding: "3px 8px" };
  const grand =
    options.highlight === "band"
      ? { border: "none", background: accent, color: "#ffffff", fontWeight: 700, fontSize: "12.5pt", padding: "6px 8px" }
      : options.highlight === "large"
        ? { border: "none", fontWeight: 800, fontSize: "16pt", paddingTop: 6 }
        : { border: "none", fontWeight: 700, fontSize: "12.5pt", borderTop: `2px solid ${accent}`, paddingTop: 6 };
  return (
    <table className="avoid" style={{ marginLeft: "auto", width: `${options.tableWidth}%`, marginTop: 10 }}>
      <tbody>
        {rows.map(([label, amount]) => (
          <tr key={label}>
            <td style={plain}>{label}</td>
            <td className="num" style={plain}>{amount}</td>
          </tr>
        ))}
        <tr>
          <td style={grand}>{last[0]}</td>
          <td className="num" style={grand}>{last[1]}</td>
        </tr>
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------
// On both: who it's for and the job
// ---------------------------------------------------------------------

const clientBox: ElementDef<WithSnapshot> = {
  type: "invoices.billTo",
  label: "Bill to",
  group: "Invoice",
  description: "The client's name and details",
  icon: "UserRound",
  styleGroups: [...ALL_STYLE],
  fields: [
    { key: "label", label: "Label", kind: "text", default: "Bill to" },
    { key: "showContact", label: "Attention line", kind: "toggle", default: true },
    { key: "showAddress", label: "Address", kind: "toggle", default: true },
    { key: "showEmail", label: "Email", kind: "toggle", default: true },
    { key: "showPhone", label: "Phone", kind: "toggle", default: true },
    { key: "showAbn", label: "ABN", kind: "toggle", default: true },
  ],
  render: ({ options, data, fill }) => {
    const client = data.snapshot.client;
    const label = fill(options.label as string);
    return (
      <div>
        {label && <div className="muted small">{label}</div>}
        {client ? (
          <>
            <div style={{ fontWeight: 700 }}>{client.businessName || client.name}</div>
            <div className="text small">
              {[
                options.showContact && client.businessName && client.businessName !== client.name ? `Attn: ${client.name}` : null,
                options.showContact && client.contactName && client.contactName !== client.name ? `Attn: ${client.contactName}` : null,
                options.showAddress ? client.address : null,
                options.showEmail ? client.email : null,
                options.showPhone ? client.phone : null,
                options.showAbn && client.abn ? `${data.snapshot.tax.registrationLabel} ${client.abn}` : null,
              ]
                .filter(Boolean)
                .join("\n")}
            </div>
          </>
        ) : (
          <div className="muted">—</div>
        )}
      </div>
    );
  },
};

const jobBox: ElementDef<WithSnapshot> = {
  type: "invoices.job",
  label: "Job",
  group: "Invoice",
  description: "What the invoice is for and where",
  icon: "Briefcase",
  styleGroups: [...ALL_STYLE],
  fields: [
    { key: "label", label: "Label", kind: "text", default: "Job" },
    { key: "showAddress", label: "Site address", kind: "toggle", default: true },
  ],
  render: ({ options, data, fill }) => (
    <div>
      {fill(options.label as string) && <div className="muted small">{fill(options.label as string)}</div>}
      <div style={{ fontWeight: 700 }}>{data.snapshot.title}</div>
      {!!options.showAddress && data.snapshot.siteAddress && <div className="text small">{data.snapshot.siteAddress}</div>}
    </div>
  ),
};

// ---------------------------------------------------------------------
// The invoice
// ---------------------------------------------------------------------

export const invoiceElements: ElementDef<InvoiceDocData>[] = [
  clientBox,
  jobBox,
  {
    type: "invoices.lineItems",
    label: "Line items",
    group: "Invoice",
    description: "What was supplied, with each line's price",
    icon: "Table",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "Details" },
      { key: "columns", label: "Columns", kind: "multi", choices: choices(["qty", "Quantity"], ["unitPrice", "Unit price"], ["amount", "Amount"], ["taxLabel", "Tax code"]), default: ["qty", "unitPrice", "amount", "taxLabel"] },
      { key: "groupBySection", label: "Group by section", kind: "toggle", default: true },
      ...TABLE_LOOK,
      { key: "descriptionWidth", label: "Description column", kind: "select", choices: choices(["auto", "As wide as it needs"], ["50", "Half"], ["60", "60%"], ["70", "70%"]), default: "auto" },
    ],
    render: ({ options, data, fill, preview }) => {
      const snapshot = data.snapshot;
      const money = moneyFor(snapshot);
      const columns = new Set(options.columns as string[]);
      const span = 1 + ["qty", "unitPrice", "amount"].filter((column) => columns.has(column)).length;
      const rows = snapshot.lines.map((line, index) => ({ ...line, index }));
      const groups = options.groupBySection ? groupBySection(rows) : [{ section: null, items: rows.map((line, index) => ({ line, index })) }];
      const heading = fill(options.heading as string);
      if (!rows.length) return preview ? <div className="empty-hint">The invoice's lines go here (this one has none yet)</div> : null;
      return (
        <div>
          {heading && <h2 className="section-title" style={{ marginTop: 18 }}>{heading}</h2>}
          <table className={tableClass(options)}>
            <thead>
              <tr>
                <th style={options.descriptionWidth !== "auto" ? { width: `${options.descriptionWidth}%` } : undefined}>Description</th>
                {columns.has("qty") && <th className="num">Qty</th>}
                {columns.has("unitPrice") && <th className="num">Unit price</th>}
                {columns.has("amount") && <th className="num">Amount</th>}
              </tr>
            </thead>
            <tbody>
              {groups.map((group, groupIndex) => [
                group.section ? (
                  <tr key={`s${groupIndex}`}>
                    <td colSpan={span} style={{ fontWeight: 700, paddingTop: 12 }}>
                      {group.section}
                    </td>
                  </tr>
                ) : null,
                ...group.items.map(({ line }) => (
                  <tr key={line.index} className="avoid">
                    <td className="text">
                      {line.description}
                      {columns.has("taxLabel") && line.taxLabel && <span className="muted small"> · {line.taxLabel}</span>}
                      {/* "As per AS/NZS 3000:2018 Cl 3.7.2" (docs/standards-block.md) */}
                      {line.standards?.map((text) => (
                        <div key={text} className="muted small">
                          {text}
                        </div>
                      ))}
                    </td>
                    {columns.has("qty") && (
                      <td className="num">
                        {qtyText(line.qty)} {line.unit !== "each" ? line.unit : ""}
                      </td>
                    )}
                    {columns.has("unitPrice") && <td className="num">{money(line.unitCents)}</td>}
                    {columns.has("amount") && <td className="num">{money(line.amountCents)}</td>}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      );
    },
  },
  {
    type: "invoices.totals",
    label: "Totals",
    group: "Invoice",
    description: "Subtotal, tax and the total",
    icon: "Sigma",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "lines", label: "Lines", kind: "multi", choices: choices(["subtotal", "Subtotal (prices without tax)"], ["tax", "Tax"]), default: ["subtotal", "tax"] },
      { key: "taxBreakdown", label: "Each tax code on its own line", kind: "toggle", default: true },
      ...TOTALS_LOOK,
    ],
    render: ({ options, data, colour }) => {
      const { totals, tax } = data.snapshot;
      const money = moneyFor(data.snapshot);
      const lines = new Set(options.lines as string[]);
      const codes = totals.taxByCode.filter((code) => code.rate > 0);
      const rows: [string, string][] = [];
      if (lines.has("subtotal") && !tax.pricesIncludeTax) rows.push(["Subtotal", money(totals.subtotalExCents)]);
      if (lines.has("tax")) {
        if (options.taxBreakdown) for (const code of codes) rows.push([`${tax.pricesIncludeTax ? `Includes ${code.label}` : code.label} (${Math.round(code.rate * 1000) / 10}%)`, money(code.taxCents)]);
        else if (codes.length) rows.push([tax.pricesIncludeTax ? `Includes ${tax.taxName}` : tax.taxName, money(taxCharged(data.snapshot))]);
      }
      return <TotalsTable rows={rows} last={[`Total ${tax.currency !== "AUD" ? `${tax.currency} ` : ""}incl. ${tax.taxName}`, money(totals.totalCents)]} options={options} accent={colour("theme:accent")} />;
    },
  },
  {
    type: "invoices.notes",
    label: "Notes",
    group: "Invoice",
    description: "The notes typed on the invoice",
    icon: "MessageSquareText",
    styleGroups: [...ALL_STYLE],
    fields: [{ key: "heading", label: "Heading", kind: "text", default: "Notes" }],
    render: ({ options, data, fill, preview }) => {
      if (!data.snapshot.notes) return preview ? <div className="empty-hint">The invoice's notes go here (this one has none)</div> : null;
      return (
        <div>
          {fill(options.heading as string) && <h2 className="section-title" style={{ marginTop: 18 }}>{fill(options.heading as string)}</h2>}
          <div className="text small">{data.snapshot.notes}</div>
        </div>
      );
    },
  },
  {
    type: "invoices.howToPay",
    label: "How to pay",
    group: "Invoice",
    description: "Your bank details (Settings › Invoicing), the reference to use and the due date",
    icon: "Landmark",
    single: true,
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "How to pay" },
      { key: "showReference", label: "Reference line", kind: "toggle", default: true },
      { key: "showDue", label: "Due date line", kind: "toggle", default: true },
    ],
    render: ({ options, data, fill, theme }) => {
      const snapshot = data.snapshot;
      const fallback = `Contact ${theme.email || snapshot.preparedBy.email}${theme.phone ? ` or call ${theme.phone}` : ""}.`;
      return (
        <div className="avoid">
          {fill(options.heading as string) && <div style={{ fontWeight: 700 }}>{fill(options.heading as string)}</div>}
          <div className="text small">{snapshot.paymentDetails || fallback}</div>
          {!!options.showReference && (snapshot.number || data.draft) && <div className="small" style={{ marginTop: 6 }}>Please use {snapshot.number ?? "the invoice number"} as the reference.</div>}
          {!!options.showDue && snapshot.dueDate && <div className="small muted">Due by {snapshot.dueDate}.</div>}
        </div>
      );
    },
  },
];

// ---------------------------------------------------------------------
// The receipt
// ---------------------------------------------------------------------

export const receiptElements: ElementDef<ReceiptDocData>[] = [
  clientBox,
  jobBox,
  {
    type: "invoices.payments",
    label: "Payments",
    group: "Receipt",
    description: "Each payment: the day, how, the reference and the amount",
    icon: "Receipt",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "Payments" },
      { key: "columns", label: "Columns", kind: "multi", choices: choices(["method", "How"], ["reference", "Reference"]), default: ["method", "reference"] },
      ...TABLE_LOOK,
    ],
    render: ({ options, data, fill }) => {
      const money = moneyFor(data.snapshot);
      const columns = new Set(options.columns as string[]);
      const heading = fill(options.heading as string);
      return (
        <div>
          {heading && <h2 className="section-title" style={{ marginTop: 18 }}>{heading}</h2>}
          <table className={tableClass(options)}>
            <thead>
              <tr>
                <th>Date</th>
                {columns.has("method") && <th>How</th>}
                {columns.has("reference") && <th>Reference</th>}
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.receipt.payments.map((payment, index) => (
                <tr key={index} className="avoid">
                  <td>{payment.paidOn}</td>
                  {columns.has("method") && <td>{payment.method ?? ""}</td>}
                  {columns.has("reference") && <td>{payment.reference ?? ""}</td>}
                  <td className="num">{money(payment.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    },
  },
  {
    type: "invoices.paidTotals",
    label: "Paid totals",
    group: "Receipt",
    description: "The invoice's total, the GST it included, what was paid and what's still owing",
    icon: "Sigma",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "lines", label: "Lines", kind: "multi", choices: choices(["total", "Invoice total"], ["tax", "Tax included"], ["paid", "Paid"]), default: ["total", "tax", "paid"] },
      { key: "last", label: "Last line", kind: "select", choices: choices(["owing", "Still owing"], ["paid", "Paid"]), default: "owing" },
      ...TOTALS_LOOK,
    ],
    render: ({ options, data, colour }) => {
      const { snapshot, receipt } = data;
      const money = moneyFor(snapshot);
      const lines = new Set(options.lines as string[]);
      const tax = taxCharged(snapshot);
      const owing = Math.max(0, snapshot.totals.totalCents - receipt.paidCents);
      const rows: [string, string][] = [];
      if (lines.has("total")) rows.push([`${snapshot.documentTitle === "Tax invoice" ? "Invoice" : snapshot.documentTitle} ${snapshot.number ?? ""} total incl. ${snapshot.tax.taxName}`.replace("  ", " "), money(snapshot.totals.totalCents)]);
      if (lines.has("tax") && tax > 0) rows.push([`Includes ${snapshot.tax.taxName}`, money(tax)]);
      if (lines.has("paid") && options.last !== "paid") rows.push(["Paid", money(receipt.paidCents)]);
      const last: [string, string] = options.last === "paid" ? ["Paid", money(receipt.paidCents)] : ["Still owing", money(owing)];
      return <TotalsTable rows={rows} last={last} options={options} accent={colour("theme:accent")} />;
    },
  },
];
