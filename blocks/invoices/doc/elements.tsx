// Elements only an invoice has: who it's billed to, the job, the lines,
// the totals, How to pay and the notes. Drawn from the frozen snapshot.

import type { Choice, ElementDef } from "@grid/block-templates/types";
import { groupBySection } from "@grid/block-quotes/money";
import { moneyFor, type InvoiceDocData } from "./values";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));
const ALL_STYLE = ["colours", "spacing", "border", "size", "alignment", "shadow", "text"] as const;
const qtyText = (quantity: number) => (Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(3).replace(/0+$/, ""));

export const invoiceElements: ElementDef<InvoiceDocData>[] = [
  {
    type: "invoices.billTo",
    label: "Bill to",
    group: "Invoice",
    description: "Who the invoice is for, with their details",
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
  },
  {
    type: "invoices.job",
    label: "Job",
    group: "Invoice",
    description: "What the invoice is for and where",
    icon: "Briefcase",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "label", label: "Label", kind: "text", default: "Job" },
      { key: "showAddress", label: "Site address", kind: "toggle", default: true },
      { key: "showNumbers", label: "Job and quote numbers", kind: "toggle", default: false },
    ],
    render: ({ options, data, fill }) => {
      const { snapshot } = data;
      const numbers = [snapshot.jobNumber ? `Job ${snapshot.jobNumber}` : null, snapshot.quoteNumbers.length ? `Quote ${snapshot.quoteNumbers.join(", ")}` : null].filter(Boolean).join(" · ");
      return (
        <div>
          {fill(options.label as string) && <div className="muted small">{fill(options.label as string)}</div>}
          <div style={{ fontWeight: 700 }}>{snapshot.title}</div>
          {!!options.showAddress && snapshot.siteAddress && <div className="text small">{snapshot.siteAddress}</div>}
          {!!options.showNumbers && numbers && <div className="small muted">{numbers}</div>}
        </div>
      );
    },
  },
  {
    type: "invoices.lineItems",
    label: "Line items",
    group: "Invoice",
    description: "What's being charged for",
    icon: "Table",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "Details" },
      { key: "columns", label: "Columns", kind: "multi", choices: choices(["qty", "Quantity"], ["unitPrice", "Unit price"], ["amount", "Amount"], ["taxLabel", "Tax code"]), default: ["qty", "unitPrice", "amount", "taxLabel"] },
      { key: "groupBySection", label: "Group by section", kind: "toggle", default: true },
      { key: "headerStyle", label: "Heading row", kind: "select", choices: choices(["filled", "Filled with colour"], ["plain", "Plain with a line"]), default: "filled" },
      { key: "rows", label: "Rows", kind: "select", choices: choices(["lines", "Lines between"], ["striped", "Striped"], ["grid", "Boxes"], ["none", "No lines"]), default: "lines" },
      { key: "descriptionWidth", label: "Description column", kind: "select", choices: choices(["auto", "As wide as it needs"], ["50", "Half"], ["60", "60%"], ["70", "70%"]), default: "auto" },
    ],
    render: ({ options, data, fill }) => {
      const money = moneyFor(data.snapshot);
      const columns = new Set(options.columns as string[]);
      const span = 1 + ["qty", "unitPrice", "amount"].filter((column) => columns.has(column)).length;
      const className = [options.headerStyle === "plain" ? "plain" : "", options.rows === "striped" ? "striped" : options.rows === "grid" ? "grid-lines" : options.rows === "none" ? "no-lines" : ""].filter(Boolean).join(" ");
      const lines = data.snapshot.lines;
      const groups = options.groupBySection ? groupBySection(lines) : [{ section: null, items: lines.map((line, index) => ({ line, index })) }];
      const heading = fill(options.heading as string);
      return (
        <div>
          {heading && <h2 className="section-title">{heading}</h2>}
          <table className={className}>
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
                ...group.items.map(({ line, index }) => (
                  <tr key={index} className="avoid">
                    <td className="text">
                      {line.description}
                      {columns.has("taxLabel") && line.taxLabel && <span className="muted small"> · {line.taxLabel}</span>}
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
      { key: "highlight", label: "Total", kind: "select", choices: choices(["line", "Bold with a line above"], ["band", "In a coloured band"], ["large", "Extra large"]), default: "line" },
      { key: "totalLabel", label: "Total's words", kind: "text", default: "Total incl. {tax_name}" },
      { key: "tableWidth", label: "Width", kind: "select", choices: choices(["46", "Narrow, on the right"], ["60", "Wider, on the right"], ["100", "Full width"]), default: "46" },
    ],
    render: ({ options, data, colour, fill }) => {
      const { snapshot } = data;
      const tax = snapshot.tax;
      const totals = snapshot.totals;
      const money = moneyFor(snapshot);
      const lines = new Set(options.lines as string[]);
      const accent = colour("theme:accent");
      const grand =
        options.highlight === "band"
          ? { background: accent, color: "#ffffff", fontWeight: 700, fontSize: "12.5pt", padding: "6px 8px" }
          : options.highlight === "large"
            ? { fontWeight: 800, fontSize: "16pt", paddingTop: 6 }
            : { fontWeight: 700, fontSize: "12.5pt", borderTop: `2px solid ${accent}`, paddingTop: 6 };
      const codes = totals.taxByCode.filter((code) => code.rate > 0);
      const cell = { border: "none", padding: "3px 8px" };
      return (
        <table className="avoid" style={{ marginLeft: "auto", width: `${options.tableWidth}%`, marginTop: 10 }}>
          <tbody>
            {lines.has("subtotal") && !tax.pricesIncludeTax && (
              <tr>
                <td style={cell}>Subtotal</td>
                <td className="num" style={cell}>{money(totals.subtotalExCents)}</td>
              </tr>
            )}
            {lines.has("tax") &&
              (options.taxBreakdown
                ? codes.map((code) => (
                    <tr key={code.label}>
                      <td style={cell}>
                        {tax.pricesIncludeTax ? `Includes ${code.label}` : code.label} ({Math.round(code.rate * 1000) / 10}%)
                      </td>
                      <td className="num" style={cell}>{money(code.taxCents)}</td>
                    </tr>
                  ))
                : codes.length > 0 && (
                    <tr>
                      <td style={cell}>{tax.pricesIncludeTax ? `Includes ${tax.taxName}` : tax.taxName}</td>
                      <td className="num" style={cell}>{money(totals.taxCents)}</td>
                    </tr>
                  ))}
            <tr>
              <td style={{ border: "none", ...grand }}>{fill(options.totalLabel as string) || `Total incl. ${tax.taxName}`}</td>
              <td className="num" style={{ border: "none", ...grand }}>{money(totals.totalCents)}</td>
            </tr>
          </tbody>
        </table>
      );
    },
  },
  {
    type: "invoices.howToPay",
    label: "How to pay",
    group: "Invoice",
    description: "Your bank details, the reference to use and the due date",
    icon: "Landmark",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "How to pay" },
      { key: "showReference", label: "Reference to use", kind: "toggle", default: true },
      { key: "showDue", label: "Due date", kind: "toggle", default: true },
    ],
    render: ({ options, data, fill, theme }) => {
      const { snapshot } = data;
      const heading = fill(options.heading as string);
      const fallback = `Contact ${data.businessEmail || theme.email || snapshot.preparedBy.email}${data.businessPhone || theme.phone ? ` or call ${data.businessPhone || theme.phone}` : ""}.`;
      return (
        <div>
          {heading && <div style={{ fontWeight: 700 }}>{heading}</div>}
          <div className="text small">{snapshot.paymentDetails || fallback}</div>
          {!!options.showReference && snapshot.number && <div className="small" style={{ marginTop: 6 }}>Please use {snapshot.number} as the reference.</div>}
          {!!options.showDue && snapshot.dueDate && <div className="small muted">Due by {snapshot.dueDate}.</div>}
        </div>
      );
    },
  },
  {
    type: "invoices.notes",
    label: "Notes",
    group: "Invoice",
    description: "The invoice's own notes, when it has some",
    icon: "StickyNote",
    styleGroups: [...ALL_STYLE],
    fields: [{ key: "heading", label: "Heading", kind: "text", default: "Notes" }],
    render: ({ options, data, fill, preview }) => {
      if (!data.snapshot.notes) return preview ? <div className="empty-hint">This invoice has no notes</div> : null;
      const heading = fill(options.heading as string);
      return (
        <div>
          {heading && <h2 className="section-title">{heading}</h2>}
          <div className="text small">{data.snapshot.notes}</div>
        </div>
      );
    },
  },
];
