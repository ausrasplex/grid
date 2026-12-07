// Elements for emails (docs/templates-block.md "Email templates"). Email
// apps are fussy (Outlook draws with Word, Gmail strips a lot), so these are
// drawn with tables and inline styles only: no flex, no CSS variables, no
// shadows, sizes in px. The editor, placeholders and options are the same
// as for documents.

import type { CSSProperties, ReactNode } from "react";
import { richFromText } from "../content";
import type { Choice, ElementDef, FieldValues, RenderInput, RenderTheme } from "../types";
import { imageSource } from "./generic";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));
/** Style groups that work in email apps (no size in mm, no shadows). */
const TEXT_STYLE = ["colours", "spacing", "border", "alignment", "text"] as const;
const BOX_STYLE = ["colours", "spacing", "border", "alignment"] as const;

/** A full-width table, the only reliable box in email. */
export function EmailTable({ children, style, className, align }: { children: ReactNode; style?: CSSProperties; className?: string; align?: "left" | "center" | "right" }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} className={className} align={align} style={{ borderCollapse: "collapse", width: "100%", ...style }}>
      <tbody>{children}</tbody>
    </table>
  );
}

const isLink = (href: string) => /^(https?:\/\/|mailto:|tel:)/i.test(href);

/** "Label: value" lines as [label, value]; empty values drop the line. */
export function detailLines(text: string): [string | null, string][] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line): [string | null, string][] => {
      const split = line.endsWith(":") ? line.length - 1 : line.indexOf(": ");
      if (split < 0) return [[null, line]];
      const value = line.slice(split + 1).trim();
      return value ? [[line.slice(0, split), value]] : [];
    });
}

/** Plain text with its line breaks kept (email apps ignore white-space: pre-line). */
function withBreaks(text: string): ReactNode {
  const lines = text.split("\n");
  return lines.map((line, index) => (
    <span key={index}>
      {line}
      {index < lines.length - 1 && <br />}
    </span>
  ));
}

const LOGO_PX: Record<string, number> = { small: 36, medium: 52, large: 76 };

function businessLines(theme: RenderTheme, fill: (text: string) => string, options: FieldValues): string[] {
  return [
    options.showAddress !== false ? theme.address : null,
    [options.showPhone !== false ? theme.phone : null, options.showEmail !== false ? theme.email : null].filter(Boolean).join("  ·  "),
    options.showWebsite !== false ? theme.website : null,
    options.showLicence !== false && theme.licenceNumber ? `${theme.licenceLabel || "Licence no."} ${theme.licenceNumber}` : null,
    ...fill(String(options.extraLines ?? "")).split("\n"),
  ]
    .map((line) => line?.trim())
    .filter((line): line is string => !!line);
}

function Logo({ theme, size }: { theme: RenderTheme; size: string }) {
  if (!theme.logoDataUrl) return null;
  const height = LOGO_PX[size] ?? 52;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={theme.logoDataUrl} alt={theme.companyName} height={height} style={{ height, width: "auto", maxWidth: 220, border: 0, display: "inline-block", verticalAlign: "middle" }} />;
}

/** A button that still looks like one in Outlook (a coloured table cell). */
function EmailButton({ input }: { input: RenderInput }) {
  const { options, fill, colour, node } = input;
  const href = fill(String(options.link ?? ""));
  const label = fill(String(options.label ?? ""));
  if (!label || (!isLink(href) && !input.preview)) return null;
  const accent = colour(String(options.colour || "theme:accent")) ?? "#b45309";
  const filled = options.look !== "outline";
  const padding = options.size === "small" ? "8px 14px" : options.size === "large" ? "14px 28px" : "11px 20px";
  const fontSize = options.size === "large" ? 17 : options.size === "small" ? 13 : 15;
  const align = (node.style.align as "left" | "center" | "right") || "left";
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0} align={align === "center" ? "center" : align === "right" ? "right" : undefined} className={options.fullWidth ? "button-table full-mobile" : "button-table"} style={{ borderCollapse: "separate" }}>
      <tbody>
        <tr>
          <td align="center" style={{ borderRadius: 6, background: filled ? accent : "transparent", border: `2px solid ${accent}` }}>
            <a href={isLink(href) ? href : undefined} style={{ display: "inline-block", padding, fontSize, fontWeight: 700, lineHeight: 1.2, color: filled ? "#ffffff" : accent, textDecoration: "none", borderRadius: 6 }}>
              {label}
            </a>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

export const emailElements: ElementDef[] = [
  {
    type: "email.header",
    label: "Email header",
    group: "Layout",
    description: "Your logo and business name across the top",
    icon: "PanelTop",
    styleGroups: [...TEXT_STYLE],
    fields: [
      { key: "layout", label: "Layout", kind: "select", choices: choices(["left", "Logo left"], ["centred", "Centred"], ["right", "Logo right"]), default: "left" },
      { key: "showLogo", label: "Show the logo", kind: "toggle", default: true },
      { key: "logoSize", label: "Logo size", kind: "select", choices: choices(["small", "Small"], ["medium", "Medium"], ["large", "Large"]), default: "medium", showIf: { key: "showLogo", values: [true] } },
      { key: "showName", label: "Show the business name", kind: "toggle", default: true },
      { key: "tagline", label: "Line under the name", kind: "text", default: "", placeholder: "e.g. {company_phone}" },
      { key: "rule", label: "Line under the header", kind: "toggle", default: true },
    ],
    render: ({ options, theme, fill, colour, preview }) => {
      const logo = options.showLogo ? <Logo theme={theme} size={String(options.logoSize)} /> : null;
      const tagline = fill(String(options.tagline ?? ""));
      const name =
        options.showName !== false || tagline ? (
          <>
            {options.showName !== false && <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.25 }}>{theme.companyName}</div>}
            {tagline && <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{tagline}</div>}
          </>
        ) : null;
      const rule = options.rule ? { borderBottom: `3px solid ${colour("theme:accent")}`, paddingBottom: 14 } : { paddingBottom: 4 };
      if (!logo && !name) return preview ? <div className="empty-hint">Turn on the logo or the name (add a logo in Branding)</div> : null;
      if (options.layout === "centred" || !logo || !name) {
        const align = options.layout === "centred" ? "center" : options.layout === "right" ? "right" : "left";
        return (
          <EmailTable>
            <tr>
              <td align={align} style={{ textAlign: align, ...rule }}>
                {logo}
                {logo && name && <div style={{ height: 8, lineHeight: "8px", fontSize: 8 }}>&nbsp;</div>}
                {name}
              </td>
            </tr>
          </EmailTable>
        );
      }
      const logoCell = (
        <td width={1} valign="middle" style={{ paddingRight: options.layout === "right" ? 0 : 14, paddingLeft: options.layout === "right" ? 14 : 0, whiteSpace: "nowrap" }}>
          {logo}
        </td>
      );
      return (
        <EmailTable style={rule}>
          <tr>
            {options.layout !== "right" && logoCell}
            <td valign="middle" style={{ textAlign: options.layout === "right" ? "left" : "left" }}>
              {name}
            </td>
            {options.layout === "right" && logoCell}
          </tr>
        </EmailTable>
      );
    },
  },
  {
    type: "heading",
    label: "Heading",
    group: "Text",
    description: "A big line of text",
    icon: "Heading",
    styleGroups: [...TEXT_STYLE],
    fields: [
      { key: "text", label: "Heading", kind: "text", default: "Heading" },
      { key: "level", label: "Size", kind: "select", choices: choices(["1", "Big"], ["2", "Medium"], ["3", "Small"]), default: "2" },
      { key: "accentColour", label: "In the accent colour", kind: "toggle", default: true },
    ],
    render: ({ options, fill, colour }) => {
      const text = fill(String(options.text ?? ""));
      if (!text) return null;
      const fontSize = options.level === "1" ? 26 : options.level === "3" ? 16 : 20;
      const style: CSSProperties = { margin: 0, fontSize, lineHeight: 1.25, fontWeight: 700, color: options.accentColour ? colour("theme:accent") : undefined };
      return options.level === "1" ? <h1 style={style}>{text}</h1> : options.level === "3" ? <h3 style={style}>{text}</h3> : <h2 style={style}>{text}</h2>;
    },
  },
  {
    type: "text",
    label: "Text",
    group: "Text",
    description: "Paragraphs, lists and links, with placeholders",
    icon: "Pilcrow",
    styleGroups: [...TEXT_STYLE],
    fields: [{ key: "content", label: "Text", kind: "richtext", default: richFromText("Type here. Press { to add a placeholder.") }],
    render: ({ options, rich }) => rich(options.content as never),
  },
  {
    type: "email.message",
    label: "Message",
    group: "Text",
    description: "What was typed in the Message box when sending, else Grid's usual words",
    icon: "MessageSquareText",
    styleGroups: [...TEXT_STYLE],
    fields: [{ key: "text", label: "Text", kind: "text", multiline: true, hint: "{message} is what was typed when sending. Line breaks are kept.", default: "{message}" }],
    render: ({ options, fill, preview }) => {
      const text = fill(String(options.text ?? "")).trim();
      if (!text) return preview ? <div className="empty-hint">The message goes here</div> : null;
      return <p style={{ margin: 0 }}>{withBreaks(text)}</p>;
    },
  },
  {
    type: "email.details",
    label: "Details box",
    group: "Text",
    description: "Key facts in a box: Total, Due, Valid until…",
    icon: "Rows3",
    styleGroups: [...TEXT_STYLE],
    fields: [
      { key: "title", label: "Title (optional)", kind: "text", default: "" },
      { key: "lines", label: "Lines", kind: "text", multiline: true, hint: "One per line, as Label: value. A line whose value is empty is left out.", default: "Total: {total}" },
      { key: "highlight", label: "Make the first line stand out", kind: "toggle", default: true },
    ],
    render: ({ options, fill, colour, preview }) => {
      const lines = detailLines(fill(String(options.lines ?? "")));
      const title = fill(String(options.title ?? ""));
      if (!lines.length && !title) return preview ? <div className="empty-hint">No details to show</div> : null;
      return (
        <EmailTable>
          {title && (
            <tr>
              <td colSpan={2} style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", paddingBottom: 6, color: colour("theme:muted") }}>
                {title}
              </td>
            </tr>
          )}
          {lines.map(([label, value], index) => {
            const big = !!options.highlight && index === 0;
            return (
              <tr key={index}>
                {label !== null ? (
                  <>
                    <td valign="top" className="muted detail-label" style={{ padding: "3px 12px 3px 0", whiteSpace: "nowrap", width: "1%", fontSize: big ? 15 : undefined }}>
                      {label}
                    </td>
                    <td valign="top" style={{ padding: "3px 0", fontWeight: big ? 700 : 600, fontSize: big ? 20 : undefined, color: big ? colour("theme:accent") : undefined }}>
                      {withBreaks(value)}
                    </td>
                  </>
                ) : (
                  <td colSpan={2} style={{ padding: "3px 0" }}>
                    {withBreaks(value)}
                  </td>
                )}
              </tr>
            );
          })}
        </EmailTable>
      );
    },
  },
  {
    type: "button",
    label: "Button",
    group: "Media",
    description: "A link that looks like a button: View quote, Pay now…",
    icon: "MousePointerClick",
    styleGroups: ["spacing", "alignment"],
    fields: [
      { key: "label", label: "Label", kind: "text", default: "Open it" },
      { key: "link", label: "Link", kind: "text", placeholder: "https:// or a placeholder", hint: "Left out of the email when the link is empty.", default: "" },
      { key: "look", label: "Look", kind: "select", choices: choices(["filled", "Filled"], ["outline", "Outline"]), default: "filled" },
      { key: "size", label: "Size", kind: "select", choices: choices(["small", "Small"], ["medium", "Medium"], ["large", "Large"]), default: "medium" },
      { key: "colour", label: "Colour", kind: "color", default: "" },
      { key: "fullWidth", label: "Full width on phones", kind: "toggle", default: true },
    ],
    render: (input) => <EmailButton input={input} />,
  },
  {
    type: "email.code",
    label: "Code",
    group: "Text",
    description: "A code in big letters, easy to read and copy",
    icon: "KeyRound",
    styleGroups: [...BOX_STYLE],
    fields: [
      { key: "text", label: "Code", kind: "text", default: "{code}" },
      { key: "size", label: "Size", kind: "select", choices: choices(["medium", "Medium"], ["large", "Large"]), default: "large" },
    ],
    render: ({ options, fill, colour }) => {
      const code = fill(String(options.text ?? ""));
      if (!code) return null;
      return (
        <div style={{ fontFamily: '"Courier New", Courier, monospace', fontSize: options.size === "medium" ? 24 : 34, fontWeight: 700, letterSpacing: "0.18em", color: colour("theme:text") }}>
          {code}
        </div>
      );
    },
  },
  {
    type: "image",
    label: "Picture",
    group: "Media",
    description: "Your logo or a picture you upload",
    icon: "Image",
    styleGroups: [...BOX_STYLE],
    fields: [
      { key: "image", label: "Picture", kind: "image", default: "logo" },
      { key: "height", label: "Height", kind: "number", min: 20, max: 400, step: 10, unit: "px", default: 80 },
      { key: "shape", label: "Corners", kind: "select", choices: choices(["square", "Square"], ["rounded", "Rounded"]), default: "square" },
      { key: "alt", label: "Describe the picture", kind: "text", hint: "Shown when the email app hides pictures, and read out by screen readers.", default: "" },
      { key: "link", label: "Link (optional)", kind: "text", placeholder: "https://", default: "" },
    ],
    render: ({ options, theme, fill, preview }) => {
      const source = imageSource(options.image, theme);
      if (!source) return preview ? <div className="empty-hint">No picture chosen{options.image === "logo" ? " (add a logo in Branding)" : ""}</div> : null;
      const height = Number(options.height) || 80;
      const picture = (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={source} alt={fill(String(options.alt ?? "")) || (options.image === "logo" ? theme.companyName : "")} height={height} style={{ height, width: "auto", maxWidth: "100%", border: 0, display: "inline-block", borderRadius: options.shape === "rounded" ? 8 : 0 }} />
      );
      const href = fill(String(options.link ?? ""));
      return isLink(href) ? <a href={href}>{picture}</a> : picture;
    },
  },
  {
    type: "divider",
    label: "Divider",
    group: "Layout",
    description: "A line across the email",
    icon: "Minus",
    styleGroups: ["spacing"],
    fields: [
      { key: "thickness", label: "Thickness", kind: "number", min: 1, max: 6, step: 1, unit: "px", default: 1 },
      { key: "lineStyle", label: "Style", kind: "select", choices: choices(["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]), default: "solid" },
      { key: "colour", label: "Colour", kind: "color", default: "" },
    ],
    render: ({ options, colour }) => (
      <EmailTable>
        <tr>
          <td style={{ borderTop: `${options.thickness}px ${options.lineStyle} ${colour(String(options.colour)) ?? "#e5e7eb"}`, fontSize: 1, lineHeight: "1px", height: 1 }}>&nbsp;</td>
        </tr>
      </EmailTable>
    ),
  },
  {
    type: "spacer",
    label: "Space",
    group: "Layout",
    description: "Empty space",
    icon: "MoveVertical",
    styleGroups: [],
    fields: [{ key: "height", label: "Height", kind: "number", min: 4, max: 120, step: 4, unit: "px", default: 24 }],
    render: ({ options }) => <div style={{ height: Number(options.height), lineHeight: `${Number(options.height)}px`, fontSize: 1 }}>&nbsp;</div>,
  },
  {
    type: "columns",
    label: "Columns",
    group: "Layout",
    description: "Two or three columns side by side (stacked on phones)",
    icon: "Columns3",
    styleGroups: [...BOX_STYLE],
    container: { slots: (options) => (options.count === "3" ? 3 : 2) },
    fields: [
      { key: "count", label: "Columns", kind: "select", choices: choices(["2", "Two"], ["3", "Three"]), default: "2" },
      { key: "ratio", label: "Widths", kind: "select", choices: choices(["equal", "Equal"], ["33-67", "Narrow, wide"], ["67-33", "Wide, narrow"]), default: "equal" },
      { key: "gap", label: "Gap", kind: "number", min: 0, max: 40, step: 4, unit: "px", default: 16 },
      { key: "stack", label: "Stack on phones", kind: "toggle", default: true },
    ],
    render: ({ options, node, children, preview }) => {
      const count = options.count === "3" ? 3 : 2;
      const ratios: Record<string, number[]> = { equal: Array(count).fill(1), "33-67": [1, 2], "67-33": [2, 1] };
      const ratio = ratios[options.ratio as string]?.length === count ? ratios[options.ratio as string]! : Array(count).fill(1);
      const total = ratio.reduce((sum, part) => sum + part, 0);
      const gap = Number(options.gap) || 0;
      return (
        <EmailTable className={options.stack ? "stack" : undefined}>
          <tr>
            {Array.from({ length: count }, (_unused, index) => (
              <td
                key={index}
                className="column"
                valign="top"
                width={`${Math.round((ratio[index]! / total) * 100)}%`}
                style={{ paddingLeft: index ? gap / 2 : 0, paddingRight: index < count - 1 ? gap / 2 : 0, verticalAlign: "top" }}
                data-slot={preview ? `${node.id}:${index}` : undefined}
              >
                {children(node.children?.[index] ?? [])}
                {preview && !(node.children?.[index] ?? []).length && <div className="empty-hint">Column {index + 1}: drag elements here</div>}
              </td>
            ))}
          </tr>
        </EmailTable>
      );
    },
  },
  {
    type: "section",
    label: "Background section",
    group: "Layout",
    description: "A coloured band behind a group of elements",
    icon: "RectangleHorizontal",
    styleGroups: [...BOX_STYLE],
    container: { slots: () => 1 },
    fields: [],
    render: ({ node, children, preview }) => (
      <div data-slot={preview ? `${node.id}:0` : undefined}>
        {children(node.children?.[0] ?? [])}
        {preview && !(node.children?.[0] ?? []).length && <div className="empty-hint">Drag elements into this section</div>}
      </div>
    ),
  },
  {
    type: "email.footer",
    label: "Business details",
    group: "Text",
    description: "Your name, address, phone and email from Branding (every client email needs these)",
    icon: "Building2",
    styleGroups: [...TEXT_STYLE],
    fields: [
      { key: "showName", label: "Business name", kind: "toggle", default: true },
      { key: "showAddress", label: "Address", kind: "toggle", default: true },
      { key: "showPhone", label: "Phone", kind: "toggle", default: true },
      { key: "showEmail", label: "Email", kind: "toggle", default: true },
      { key: "showWebsite", label: "Website", kind: "toggle", default: true },
      { key: "showLicence", label: "Licence", kind: "toggle", default: true },
      { key: "extraLines", label: "Extra lines", kind: "text", multiline: true, default: "{company_registration}" },
    ],
    render: ({ options, theme, fill }) => {
      const lines = businessLines(theme, fill, options);
      return (
        <div className="small">
          {options.showName !== false && <div style={{ fontWeight: 700 }}>{theme.companyName}</div>}
          {lines.map((line, index) => (
            <div key={index}>{line}</div>
          ))}
        </div>
      );
    },
  },
];
