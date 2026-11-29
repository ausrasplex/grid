// Elements only a quote has (docs/quotations-block.md §6a "Blocks registered
// by quotes"): the client and job boxes, line items, optional extras,
// totals, terms and the acceptance box. Drawn from the frozen snapshot.

import type { Choice, ElementDef } from "@grid/block-templates/types";
import { groupBySection } from "../money";
import { displayRows, estimateRange, totalsFor, type DisplayRow } from "../snapshot";
import { moneyFor, type QuoteDocData } from "./values";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));
const ALL_STYLE = ["colours", "spacing", "border", "size", "alignment", "shadow", "text"] as const;

const qtyText = (quantity: number) => (Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(3).replace(/0+$/, ""));

const TABLE_FIELDS = [
  { key: "columns", label: "Columns", kind: "multi" as const, choices: choices(["qty", "Quantity"], ["unitPrice", "Unit price"], ["amount", "Amount"], ["taxLabel", "Tax code"]), default: ["qty", "unitPrice", "amount", "taxLabel"] },
  { key: "groupBySection", label: "Group by section", kind: "toggle" as const, default: true },
  { key: "headerStyle", label: "Heading row", kind: "select" as const, choices: choices(["filled", "Filled with colour"], ["plain", "Plain with a line"]), default: "filled" },
  { key: "rows", label: "Rows", kind: "select" as const, choices: choices(["lines", "Lines between"], ["striped", "Striped"], ["grid", "Boxes"], ["none", "No lines"]), default: "lines" },
  { key: "descriptionWidth", label: "Description column", kind: "select" as const, choices: choices(["auto", "As wide as it needs"], ["50", "Half"], ["60", "60%"], ["70", "70%"]), default: "auto" },
];

/** A row: a line, or a Kit shown as one line (docs/kits-block.md). */
type Line = DisplayRow;

function LineTable({ rows, data, options, chosenColumn }: { rows: Line[]; data: QuoteDocData; options: Record<string, unknown>; chosenColumn: boolean }) {
  const money = moneyFor(data.snapshot);
  const columns = new Set(options.columns as string[]);
  const chosen = new Set(data.accepted?.chosen ?? []);
  const span = 1 + ["qty", "unitPrice", "amount"].filter((column) => columns.has(column)).length + (chosenColumn ? 1 : 0);
  const className = [options.headerStyle === "plain" ? "plain" : "", options.rows === "striped" ? "striped" : options.rows === "grid" ? "grid-lines" : options.rows === "none" ? "no-lines" : ""].filter(Boolean).join(" ");
  const groups = options.groupBySection ? groupBySection(rows) : [{ section: null, items: rows.map((line, index) => ({ line, index })) }];
  return (
    <table className={className}>
      <thead>
        <tr>
          <th style={options.descriptionWidth !== "auto" ? { width: `${options.descriptionWidth}%` } : undefined}>Description</th>
          {columns.has("qty") && <th className="num">Qty</th>}
          {columns.has("unitPrice") && <th className="num">Unit price</th>}
          {columns.has("amount") && <th className="num">Amount</th>}
          {chosenColumn && <th className="num">Chosen</th>}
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
                {line.detail && <div className="muted small" style={{ whiteSpace: "pre-line" }}>{line.detail}</div>}
              </td>
              {columns.has("qty") && (
                <td className="num">
                  {qtyText(line.qty)} {line.unit !== "each" ? line.unit : ""}
                </td>
              )}
              {columns.has("unitPrice") && <td className="num">{money(line.unitCents)}</td>}
              {columns.has("amount") && <td className="num">{money(line.amountCents)}</td>}
              {chosenColumn && <td className="num" style={{ fontWeight: 700 }}>{chosen.has(line.index) ? "✓ Yes" : "No"}</td>}
            </tr>
          )),
        ])}
      </tbody>
    </table>
  );
}

// A Kit shown as one line is one row (indexes stay the snapshot's).
const indexed = (data: QuoteDocData) => displayRows(data.snapshot.lines);

export const quoteElements: ElementDef<QuoteDocData>[] = [
  {
    type: "quotes.preparedFor",
    label: "Prepared for",
    group: "Quote",
    description: "The client's name and details",
    icon: "UserRound",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "label", label: "Label", kind: "text", default: "Prepared for" },
      { key: "showBusiness", label: "Role and business", kind: "toggle", default: true },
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
              <div style={{ fontWeight: 700 }}>{client.name}</div>
              <div className="text small">
                {[
                  options.showBusiness ? [client.role, client.businessName].filter(Boolean).join(", ") || null : null,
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
    type: "quotes.job",
    label: "Job",
    group: "Quote",
    description: "What the quote is for and where",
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
  },
  {
    type: "quotes.intro",
    label: "Introduction",
    group: "Quote",
    description: "The introduction typed on the quote",
    icon: "MessageSquareText",
    styleGroups: [...ALL_STYLE],
    fields: [{ key: "heading", label: "Heading (optional)", kind: "text", default: "" }],
    render: ({ options, data, fill, preview }) => {
      if (!data.snapshot.intro) return preview ? <div className="empty-hint">The quote's introduction goes here (this quote has none)</div> : null;
      return (
        <div>
          {fill(options.heading as string) && <h2 className="section-title">{fill(options.heading as string)}</h2>}
          <p className="text" style={{ margin: 0 }}>{data.snapshot.intro}</p>
        </div>
      );
    },
  },
  {
    type: "quotes.lineItems",
    label: "Line items",
    group: "Quote",
    description: "The prices: itemised, by section or as a scope list",
    icon: "Table",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "{quote_lines_heading}" },
      {
        key: "view",
        label: "Show as",
        kind: "select",
        choices: choices(["quote", "What the quote says (Itemised, Sections or Lump sum)"], ["itemised", "Always itemised"], ["sections", "Always section totals"], ["lump", "Always a scope list"]),
        default: "quote",
      },
      ...TABLE_FIELDS,
    ],
    render: ({ options, data, fill }) => {
      const main = indexed(data).filter((line) => !line.optional);
      const view = options.view === "quote" ? data.snapshot.clientView : options.view === "itemised" ? "ITEMISED" : options.view === "sections" ? "SECTIONS" : "LUMP";
      const money = moneyFor(data.snapshot);
      const heading = fill(options.heading as string);
      const sections = new Map<string, number>();
      for (const line of main) sections.set(line.section || "Works", (sections.get(line.section || "Works") ?? 0) + line.amountCents);
      return (
        <div>
          {heading && <h2 className="section-title" style={{ marginTop: 18 }}>{heading}</h2>}
          {view === "ITEMISED" && <LineTable rows={main} data={data} options={options} chosenColumn={false} />}
          {view === "SECTIONS" && (
            <table className={options.headerStyle === "plain" ? "plain" : undefined}>
              <thead>
                <tr>
                  <th>Section</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {[...sections].map(([name, cents]) => (
                  <tr key={name} className="avoid">
                    <td>{name}</td>
                    <td className="num">{money(cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {view === "LUMP" && (
            <ul className="text" style={{ margin: 0 }}>
              {main.map((line) => (
                <li key={line.index}>{line.description}</li>
              ))}
            </ul>
          )}
        </div>
      );
    },
  },
  {
    type: "quotes.options",
    label: "Optional extras",
    group: "Quote",
    description: "Extras the client can choose when accepting",
    icon: "ListPlus",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "Optional extras" },
      { key: "note", label: "Note under the heading", kind: "toggle", default: true },
      ...TABLE_FIELDS,
    ],
    render: ({ options, data, fill, preview }) => {
      const extras = indexed(data).filter((line) => line.optional);
      if (!extras.length) return preview ? <div className="empty-hint">Optional extras show here when a quote has them</div> : null;
      return (
        <div>
          {fill(options.heading as string) && <h2 className="section-title" style={{ marginTop: 18 }}>{fill(options.heading as string)}</h2>}
          {!!options.note && (
            <p className="muted small" style={{ margin: "0 0 6px" }}>
              {data.accepted ? "Extras marked Yes were chosen when this quote was accepted and are included in the total." : "Not included in the total. Choose any you'd like when you accept."}
            </p>
          )}
          <LineTable rows={extras} data={data} options={options} chosenColumn={!!data.accepted} />
        </div>
      );
    },
  },
  {
    type: "quotes.totals",
    label: "Totals",
    group: "Quote",
    description: "Subtotal, tax and the total",
    icon: "Sigma",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "lines", label: "Lines", kind: "multi", choices: choices(["subtotal", "Subtotal (prices without tax)"], ["tax", "Tax"]), default: ["subtotal", "tax"] },
      { key: "taxBreakdown", label: "Each tax code on its own line", kind: "toggle", default: true },
      { key: "highlight", label: "Total", kind: "select", choices: choices(["line", "Bold with a line above"], ["band", "In a coloured band"], ["large", "Extra large"]), default: "line" },
      { key: "tableWidth", label: "Width", kind: "select", choices: choices(["46", "Narrow, on the right"], ["60", "Wider, on the right"], ["100", "Full width"]), default: "46" },
    ],
    render: ({ options, data, colour }) => {
      const tax = data.snapshot.tax;
      const totals = data.accepted ? totalsFor(data.snapshot, data.accepted.chosen) : data.snapshot.totals;
      const money = moneyFor(data.snapshot);
      const lines = new Set(options.lines as string[]);
      const accent = colour("theme:accent");
      const grand =
        options.highlight === "band"
          ? { background: accent, color: "#ffffff", fontWeight: 700, fontSize: "12.5pt", padding: "6px 8px" }
          : options.highlight === "large"
            ? { fontWeight: 800, fontSize: "16pt", paddingTop: 6 }
            : { fontWeight: 700, fontSize: "12.5pt", borderTop: `2px solid ${accent}`, paddingTop: 6 };
      const codes = totals.taxByCode.filter((code) => code.rate > 0);
      // An Estimate's total says so, as a range when it has one (docs/kits-block.md "Estimates").
      const estimate = data.snapshot.estimate;
      return (
        <table className="avoid" style={{ marginLeft: "auto", width: `${options.tableWidth}%`, marginTop: 10 }}>
          <tbody>
            {lines.has("subtotal") && !tax.pricesIncludeTax && (
              <tr>
                <td style={{ border: "none", padding: "3px 8px" }}>Subtotal</td>
                <td className="num" style={{ border: "none", padding: "3px 8px" }}>{money(totals.subtotalExCents)}</td>
              </tr>
            )}
            {lines.has("tax") &&
              (options.taxBreakdown
                ? codes.map((code) => (
                    <tr key={code.label}>
                      <td style={{ border: "none", padding: "3px 8px" }}>
                        {tax.pricesIncludeTax ? `Includes ${code.label}` : code.label} ({Math.round(code.rate * 1000) / 10}%)
                      </td>
                      <td className="num" style={{ border: "none", padding: "3px 8px" }}>{money(code.taxCents)}</td>
                    </tr>
                  ))
                : codes.length > 0 && (
                    <tr>
                      <td style={{ border: "none", padding: "3px 8px" }}>{tax.pricesIncludeTax ? `Includes ${tax.taxName}` : tax.taxName}</td>
                      <td className="num" style={{ border: "none", padding: "3px 8px" }}>{money(totals.taxCents)}</td>
                    </tr>
                  ))}
            <tr>
              <td style={{ border: "none", ...grand }}>
                {estimate ? "Estimated total" : "Total"} {tax.currency !== "AUD" ? tax.currency : ""} incl. {tax.taxName}
              </td>
              <td className="num" style={{ border: "none", ...grand }}>
                {estimate?.rangePct ? `${money(estimateRange(totals.totalCents, estimate.rangePct).lowCents)} – ${money(estimateRange(totals.totalCents, estimate.rangePct).highCents)}` : money(totals.totalCents)}
              </td>
            </tr>
            {estimate && (
              <tr>
                <td colSpan={2} className="small" style={{ border: "none", padding: "4px 8px", fontWeight: 700 }}>
                  Estimate: not a fixed price.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      );
    },
  },
  {
    type: "quotes.terms",
    label: "Terms",
    group: "Quote",
    description: "The quote's Terms box (standard terms from Settings)",
    icon: "ScrollText",
    styleGroups: [...ALL_STYLE],
    fields: [{ key: "heading", label: "Heading", kind: "text", default: "Terms" }],
    render: ({ options, data, fill, preview }) => {
      if (!data.snapshot.terms) return preview ? <div className="empty-hint">The quote's terms go here (this quote has none)</div> : null;
      return (
        <div>
          {fill(options.heading as string) && <h2 className="section-title" style={{ marginTop: 18 }}>{fill(options.heading as string)}</h2>}
          <div className="text small">{data.snapshot.terms}</div>
        </div>
      );
    },
  },
  {
    type: "quotes.termsFile",
    label: "T&C file note",
    group: "Quote",
    description: "Says the Terms & conditions file goes with the quote (shown only when it does)",
    icon: "ScrollText",
    styleGroups: [...ALL_STYLE],
    fields: [{ key: "text", label: "Wording", kind: "text", multiline: true, default: "The Terms & conditions ({quote_terms_file_name}) are {quote_terms_file_where} and form part of this quote." }],
    render: ({ options, data, fill, preview }) => {
      if (!data.snapshot.termsFile) return preview ? <div className="empty-hint">Shows when the quote goes with a Terms &amp; conditions file</div> : null;
      return <div className="text small">{fill(options.text as string)}</div>;
    },
  },
  {
    type: "quotes.acceptance",
    label: "How to accept",
    group: "Quote",
    description: "How to accept, and the signature once it's signed online",
    icon: "Signature",
    single: true,
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "heading", label: "Heading", kind: "text", default: "To accept" },
      { key: "instructions", label: "How to accept", kind: "text", multiline: true, default: "{quote_accept_instructions}" },
      { key: "showPreparedBy", label: "Prepared by line", kind: "toggle", default: true },
      { key: "acceptedHeading", label: "Heading once accepted", kind: "text", default: "Accepted" },
    ],
    render: ({ options, data, fill }) => {
      const tax = data.snapshot.tax;
      const accepted = data.accepted;
      if (accepted) {
        const totals = totalsFor(data.snapshot, accepted.chosen);
        return (
          <div className="avoid">
            <div style={{ fontWeight: 700 }}>{fill(options.acceptedHeading as string)}</div>
            <div className="small">
              I accept this {tax.documentTitle.toLowerCase()}, including the terms and the extras chosen above, for {moneyFor(data.snapshot)(totals.totalCents)} incl. {tax.taxName}.
            </div>
            <div style={{ display: "flex", gap: 16, marginTop: 10, alignItems: "flex-end" }}>
              <div style={{ flex: 1 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={accepted.signatureDataUrl} alt="Signature" style={{ maxHeight: 70, maxWidth: "100%", display: "block" }} />
                <div style={{ borderTop: "1px solid #9ca3af", paddingTop: 4 }} className="small">
                  {[accepted.signerName, accepted.signerTitle, accepted.signerCompany].filter(Boolean).join(", ")}
                </div>
              </div>
              <div className="small" style={{ flex: 1 }}>
                <div className="muted">Signed electronically</div>
                {new Date(accepted.signedAt).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })}
                {data.certificate && <div className="muted">Verify code {data.certificate.verifyCode}</div>}
              </div>
            </div>
          </div>
        );
      }
      // An Estimate isn't accepted: say what it is and what happens next instead.
      if (data.snapshot.estimate) {
        return (
          <div className="avoid">
            <div style={{ fontWeight: 700 }}>About this estimate</div>
            <div className="small text">{fill("{quote_accept_instructions}")}</div>
            {!!options.showPreparedBy && <div className="small muted" style={{ marginTop: 6 }}>Prepared by {data.snapshot.preparedBy.name}</div>}
          </div>
        );
      }
      return (
        <div className="avoid">
          {fill(options.heading as string) && <div style={{ fontWeight: 700 }}>{fill(options.heading as string)}</div>}
          <div className="small text">{fill(options.instructions as string)}</div>
          {!!options.showPreparedBy && <div className="small muted" style={{ marginTop: 6 }}>Prepared by {data.snapshot.preparedBy.name}</div>}
        </div>
      );
    },
  },
];
