// Elements every document type has (docs/templates-block.md "Template
// editor"): the header, text, pictures, layout. Blocks add their own
// (quote line items…) when they register a document type.

import type { ReactNode } from "react";
import { FONT_SIZE_PT, richFromText } from "../content";
import type { Choice, ElementDef, FieldValues, RenderTheme } from "../types";

const choices = (...pairs: [string, string][]): Choice[] => pairs.map(([value, label]) => ({ value, label }));
const ALL_STYLE = ["colours", "spacing", "border", "size", "alignment", "shadow", "text"] as const;
const BOX_STYLE = ["colours", "spacing", "border", "size", "alignment", "shadow"] as const;

/** A picture element's source: an uploaded picture or the logo, as a data: URL. */
export function imageSource(value: unknown, theme: RenderTheme): string | null {
  if (value === "logo") return theme.logoDataUrl;
  return typeof value === "string" && value ? (theme.images[value] ?? null) : null;
}

/** "Label: value" lines, each split into a muted label and its value. Empty values drop the line. */
function metaLines(text: string): ReactNode {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      // "Label: value". Trimming took the space off "Quote: " when its value is empty, so a line ending in ":" counts too.
      const split = line.endsWith(":") ? line.length - 1 : line.indexOf(": ");
      if (split < 0) return <div key={index}>{line}</div>;
      const value = line.slice(split + 1).trim();
      if (!value) return null;
      return (
        <div key={index}>
          <span className="muted">{line.slice(0, split)}</span> {value}
        </div>
      );
    });
}

const LOGO_HEIGHT: Record<string, number> = { small: 40, medium: 64, large: 96 };

function businessLines(theme: RenderTheme, fill: (text: string) => string, extra: string, options: FieldValues) {
  return [
    options.showAddress !== false ? theme.address : null,
    [options.showPhone !== false ? theme.phone : null, options.showEmail !== false ? theme.email : null].filter(Boolean).join("  ·  "),
    options.showWebsite !== false ? theme.website : null,
    ...fill(extra).split("\n"),
    options.showLicence !== false && theme.licenceNumber ? `${theme.licenceLabel || "Licence no."} ${theme.licenceNumber}` : null,
  ]
    .map((line) => line?.trim())
    .filter(Boolean)
    .join("\n");
}

export const genericElements: ElementDef[] = [
  {
    type: "header",
    label: "Document header",
    group: "Layout",
    description: "Your logo and details, with the title and number",
    icon: "PanelTop",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "layout", label: "Layout", kind: "select", choices: choices(["logoLeft", "Logo left, title right"], ["centred", "Centred"], ["logoRight", "Title left, logo right"]), default: "logoLeft" },
      { key: "showLogo", label: "Show the logo", kind: "toggle", default: true },
      { key: "logoSize", label: "Logo size", kind: "select", choices: choices(["small", "Small"], ["medium", "Medium"], ["large", "Large"]), default: "medium", showIf: { key: "showLogo", values: [true] } },
      { key: "showName", label: "Show the business name", kind: "toggle", default: true },
      { key: "showDetails", label: "Show your details", kind: "toggle", default: true },
      { key: "extraLines", label: "Extra lines under your details", kind: "text", multiline: true, default: "{company_registration}", showIf: { key: "showDetails", values: [true] } },
      { key: "title", label: "Title", kind: "text", default: "{document_title}" },
      { key: "meta", label: "Lines under the title", kind: "text", multiline: true, hint: "One per line, as Label: value. A line whose value is empty is left out.", default: "" },
      { key: "rule", label: "Line under the header", kind: "toggle", default: true },
    ],
    render: ({ options, theme, fill }) => {
      const logo = options.showLogo && theme.logoDataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={theme.logoDataUrl} alt="" style={{ maxHeight: LOGO_HEIGHT[options.logoSize as string] ?? 64, maxWidth: 200, objectFit: "contain" }} />
      ) : null;
      const brand = (
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexDirection: options.layout === "centred" ? "column" : options.layout === "logoRight" ? "row-reverse" : "row", ...(options.layout === "centred" ? { alignItems: "center" } : {}) }}>
          {logo}
          <div style={{ textAlign: options.layout === "centred" ? "center" : options.layout === "logoRight" ? "right" : "left" }}>
            {options.showName !== false && <p style={{ fontSize: "14pt", fontWeight: 700, margin: 0 }}>{theme.companyName}</p>}
            {options.showDetails !== false && <div className="muted text" style={{ fontSize: "9pt", marginTop: 2 }}>{businessLines(theme, fill, options.extraLines as string, {})}</div>}
          </div>
        </div>
      );
      const title = (
        <div style={{ textAlign: options.layout === "centred" ? "center" : options.layout === "logoRight" ? "left" : "right" }}>
          {fill(options.title as string) && <h1 className="accent" style={{ margin: 0, fontSize: "20pt", letterSpacing: "0.02em", textTransform: "uppercase" }}>{fill(options.title as string)}</h1>}
          <div style={{ fontSize: "9.5pt", marginTop: 4, whiteSpace: "nowrap" }}>{metaLines(fill(options.meta as string))}</div>
        </div>
      );
      return (
        <header
          style={{
            display: "flex",
            flexDirection: options.layout === "centred" ? "column" : options.layout === "logoRight" ? "row-reverse" : "row",
            justifyContent: "space-between",
            alignItems: options.layout === "centred" ? "center" : "flex-start",
            gap: options.layout === "centred" ? 10 : 24,
            paddingBottom: 14,
            borderBottom: options.rule ? "3px solid var(--accent)" : undefined,
          }}
          className="doc-head"
        >
          {brand}
          {title}
        </header>
      );
    },
  },
  {
    type: "heading",
    label: "Heading",
    group: "Text",
    description: "A title for a part of the document",
    icon: "Heading",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "text", label: "Heading", kind: "text", default: "Heading" },
      { key: "level", label: "Level", kind: "select", choices: choices(["1", "Big (H1)"], ["2", "Medium (H2)"], ["3", "Small (H3)"]), default: "2" },
      { key: "accentLine", label: "Accent line under it", kind: "toggle", default: false },
    ],
    render: ({ options, fill }) => {
      const text = fill(options.text as string);
      if (!text) return null;
      const size = options.level === "1" ? "18pt" : options.level === "3" ? "10.5pt" : "12pt";
      const style = { margin: 0, fontSize: size, paddingBottom: options.accentLine ? 4 : 0, borderBottom: options.accentLine ? "2px solid currentColor" : undefined };
      return options.level === "1" ? <h1 className="accent" style={style}>{text}</h1> : options.level === "3" ? <h3 style={style}>{text}</h3> : <h2 className="accent" style={style}>{text}</h2>;
    },
  },
  {
    type: "text",
    label: "Text",
    group: "Text",
    description: "Paragraphs, lists and links, with placeholders",
    icon: "Pilcrow",
    styleGroups: [...ALL_STYLE],
    fields: [{ key: "content", label: "Text", kind: "richtext", default: richFromText("Type here. Press { to add a placeholder.") }],
    render: ({ options, rich }) => rich(options.content as never),
  },
  {
    type: "companyDetails",
    label: "Business details",
    group: "Text",
    description: "Your name, address, phone and numbers from Branding",
    icon: "Building2",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "showName", label: "Business name", kind: "toggle", default: true },
      { key: "showAddress", label: "Address", kind: "toggle", default: true },
      { key: "showPhone", label: "Phone", kind: "toggle", default: true },
      { key: "showEmail", label: "Email", kind: "toggle", default: true },
      { key: "showWebsite", label: "Website", kind: "toggle", default: true },
      { key: "showLicence", label: "Licence", kind: "toggle", default: true },
      { key: "extraLines", label: "Extra lines", kind: "text", multiline: true, default: "{company_registration}" },
    ],
    render: ({ options, theme, fill }) => (
      <div>
        {!!options.showName && <div style={{ fontWeight: 700 }}>{theme.companyName}</div>}
        <div className="text">{businessLines(theme, fill, options.extraLines as string, options)}</div>
      </div>
    ),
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
      { key: "height", label: "Height", kind: "number", min: 5, max: 200, step: 5, unit: "mm", default: 30 },
      { key: "fit", label: "Fit", kind: "select", choices: choices(["contain", "Whole picture"], ["cover", "Fill and crop"]), default: "contain" },
      { key: "shape", label: "Shape", kind: "select", choices: choices(["square", "Square corners"], ["rounded", "Rounded"], ["circle", "Circle"]), default: "square" },
      { key: "alt", label: "Describe the picture", kind: "text", hint: "Read out by screen readers in the online view.", default: "" },
      { key: "link", label: "Link (optional)", kind: "text", placeholder: "https://", default: "" },
    ],
    render: ({ options, theme, fill, preview }) => {
      const source = imageSource(options.image, theme);
      if (!source) return preview ? <div className="empty-hint">No picture chosen{options.image === "logo" ? " (add a logo in Branding)" : ""}</div> : null;
      const height = `${options.height}mm`;
      const radius = options.shape === "circle" ? "50%" : options.shape === "rounded" ? "8pt" : 0;
      const picture = (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={source}
          alt={fill(options.alt as string)}
          style={{ height, width: options.shape === "circle" ? height : options.fit === "cover" ? "100%" : "auto", maxWidth: "100%", objectFit: options.fit as "contain" | "cover", borderRadius: radius, display: "inline-block" }}
        />
      );
      const href = fill(options.link as string);
      return /^(https?:\/\/|mailto:|tel:)/i.test(href) ? <a href={href}>{picture}</a> : picture;
    },
  },
  {
    type: "divider",
    label: "Divider",
    group: "Layout",
    description: "A line across the page",
    icon: "Minus",
    styleGroups: ["spacing", "alignment"],
    fields: [
      { key: "thickness", label: "Thickness", kind: "number", min: 0.5, max: 6, step: 0.5, unit: "pt", default: 1 },
      { key: "lineStyle", label: "Style", kind: "select", choices: choices(["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]), default: "solid" },
      { key: "colour", label: "Colour", kind: "color", default: "" },
      { key: "length", label: "Length", kind: "select", choices: choices(["100", "Full"], ["75", "75%"], ["50", "Half"], ["25", "A quarter"]), default: "100" },
    ],
    render: ({ options, node, colour }) => (
      <hr
        style={{
          border: "none",
          borderTop: `${options.thickness}pt ${options.lineStyle} ${colour(options.colour as string) ?? "#d1d5db"}`,
          width: `${options.length}%`,
          margin: node.style.align === "center" ? "0 auto" : node.style.align === "right" ? "0 0 0 auto" : 0,
        }}
      />
    ),
  },
  {
    type: "spacer",
    label: "Space",
    group: "Layout",
    description: "Empty space",
    icon: "MoveVertical",
    styleGroups: [],
    fields: [{ key: "height", label: "Height", kind: "number", min: 1, max: 120, step: 1, unit: "mm", default: 8 }],
    render: ({ options }) => <div style={{ height: `${options.height}mm` }} />,
  },
  {
    type: "pageBreak",
    label: "Page break",
    group: "Layout",
    description: "Start a new page in the PDF",
    icon: "SeparatorHorizontal",
    styleGroups: [],
    fields: [],
    render: () => <div className="page-break" />,
  },
  {
    type: "columns",
    label: "Columns",
    group: "Layout",
    description: "Two or three columns side by side",
    icon: "Columns3",
    styleGroups: [...BOX_STYLE],
    container: { slots: (options) => (options.count === "3" ? 3 : 2) },
    fields: [
      { key: "count", label: "Columns", kind: "select", choices: choices(["2", "Two"], ["3", "Three"]), default: "2" },
      {
        key: "ratio",
        label: "Widths",
        kind: "select",
        choices: choices(["equal", "Equal"], ["33-67", "Narrow, wide"], ["67-33", "Wide, narrow"], ["25-75", "Quarter, three quarters"], ["75-25", "Three quarters, quarter"], ["25-50-25", "Narrow, wide, narrow (3)"]),
        default: "equal",
      },
      { key: "gap", label: "Gap", kind: "number", min: 0, max: 40, step: 2, unit: "pt", default: 12 },
      { key: "stack", label: "Stack on phones (online view)", kind: "toggle", default: true },
    ],
    render: ({ options, node, children, preview }) => {
      const count = options.count === "3" ? 3 : 2;
      const ratios: Record<string, number[]> = { equal: Array(count).fill(1), "33-67": [1, 2], "67-33": [2, 1], "25-75": [1, 3], "75-25": [3, 1], "25-50-25": [1, 2, 1] };
      const ratio = ratios[options.ratio as string]?.length === count ? ratios[options.ratio as string]! : Array(count).fill(1);
      return (
        <div className={`columns${options.stack ? " stack" : ""}`} style={{ gap: `${options.gap}pt` }}>
          {Array.from({ length: count }, (_unused, index) => (
            <div key={index} className="column" style={{ flex: `${ratio[index]} 1 0` }} data-slot={preview ? `${node.id}:${index}` : undefined}>
              {children(node.children?.[index] ?? [])}
              {preview && !(node.children?.[index] ?? []).length && <div className="empty-hint">Column {index + 1}: drag elements here</div>}
            </div>
          ))}
        </div>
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
    fields: [
      { key: "backgroundImage", label: "Background picture (PDF only)", kind: "image", default: "" },
      { key: "keepTogether", label: "Keep on one page", kind: "toggle", default: false },
    ],
    render: ({ options, node, children, theme, preview, format }) => {
      const picture = format === "pdf" || preview ? imageSource(options.backgroundImage, theme) : null;
      return (
        <div className={options.keepTogether ? "avoid" : undefined} style={picture ? { backgroundImage: `url("${picture}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined} data-slot={preview ? `${node.id}:0` : undefined}>
          {children(node.children?.[0] ?? [])}
          {preview && !(node.children?.[0] ?? []).length && <div className="empty-hint">Drag elements into this section</div>}
        </div>
      );
    },
  },
  {
    type: "signature",
    label: "Signature lines",
    group: "Text",
    description: "Lines to sign by hand on a printed copy",
    icon: "PenLine",
    styleGroups: [...ALL_STYLE],
    fields: [
      { key: "people", label: "People signing", kind: "select", choices: choices(["1", "One"], ["2", "Two"]), default: "1" },
      { key: "firstLabel", label: "First heading", kind: "text", default: "Client" },
      { key: "secondLabel", label: "Second heading", kind: "text", default: "{company_name}", showIf: { key: "people", values: ["2"] } },
      { key: "lines", label: "Lines", kind: "multi", choices: choices(["name", "Name"], ["position", "Position"], ["signature", "Signature"], ["date", "Date"]), default: ["name", "signature", "date"] },
    ],
    render: ({ options, fill }) => {
      const labels: Record<string, string> = { name: "Name", position: "Position", signature: "Signature", date: "Date" };
      const block = (heading: string, key: number) => (
        <div key={key} style={{ flex: 1 }}>
          {heading && <div style={{ fontWeight: 700, marginBottom: 6 }}>{heading}</div>}
          {(options.lines as string[]).map((line) => (
            <div key={line} style={{ display: "flex", alignItems: "flex-end", gap: 8, height: line === "signature" ? 44 : 28 }}>
              <span className="muted small" style={{ width: 62 }}>{labels[line]}</span>
              <span style={{ flex: 1, borderBottom: "1px solid #9ca3af" }} />
            </div>
          ))}
        </div>
      );
      return (
        <div className="avoid" style={{ display: "flex", gap: 24 }}>
          {block(fill(options.firstLabel as string), 0)}
          {options.people === "2" && block(fill(options.secondLabel as string), 1)}
        </div>
      );
    },
  },
  {
    type: "button",
    label: "Button",
    group: "Media",
    description: "A link that looks like a button (online view and PDF)",
    icon: "MousePointerClick",
    styleGroups: ["spacing", "alignment"],
    fields: [
      { key: "label", label: "Label", kind: "text", default: "Contact us" },
      { key: "link", label: "Link", kind: "text", placeholder: "https:// or mailto:", default: "mailto:{company_email}" },
      { key: "look", label: "Look", kind: "select", choices: choices(["filled", "Filled"], ["outline", "Outline"]), default: "filled" },
      { key: "size", label: "Size", kind: "select", choices: choices(["small", "Small"], ["medium", "Medium"], ["large", "Large"]), default: "medium" },
      { key: "fullWidth", label: "Full width on phones", kind: "toggle", default: true },
    ],
    render: ({ options, fill }) => {
      const href = fill(options.link as string);
      const label = fill(options.label as string);
      if (!label) return null;
      const padding = options.size === "small" ? "5pt 10pt" : options.size === "large" ? "10pt 20pt" : "7pt 14pt";
      const fontSize = `${options.size === "large" ? FONT_SIZE_PT.lg : FONT_SIZE_PT.base}pt`;
      const style = {
        display: "inline-block",
        padding,
        fontSize,
        fontWeight: 700,
        borderRadius: "6pt",
        textDecoration: "none",
        border: "1.5pt solid var(--accent)",
        background: options.look === "filled" ? "var(--accent)" : "transparent",
        color: options.look === "filled" ? "#ffffff" : "var(--accent)",
      };
      return /^(https?:\/\/|mailto:|tel:)/i.test(href) ? (
        <a href={href} style={style} className={options.fullWidth ? "button full-mobile" : "button"}>
          {label}
        </a>
      ) : (
        <span style={style}>{label}</span>
      );
    },
  },
];
