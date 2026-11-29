// A template drawn as a complete HTML page: the same HTML becomes the PDF
// (through renderPdf) and the editor's live preview. Every value comes from
// the cleaned content (content.ts) and is escaped by React; rich text is
// drawn node by node from its JSON, never as HTML.

import type { CSSProperties, ReactNode } from "react";
import { FONT_SIZE_PT, FONT_STACKS, MARGINS_MM, resolveColour, styleFieldsFor, cleanFields } from "./content";
import { artImages, marginsWithArt, pageSizeMm, type DrawnArt } from "./art";
import { fillText, hasValue } from "./placeholders";
import type { ElementDef, ElementNode, FieldValues, PlaceholderValues, RenderTheme, RichDoc, RichNode, TemplateContent } from "./types";

export interface Palette {
  accent: string;
  text: string;
  muted: string;
}

export function paletteFor(content: TemplateContent, theme: RenderTheme): Palette {
  const base = { accent: theme.accent, text: theme.text, muted: theme.muted };
  return {
    accent: resolveColour(content.defaults.accentColor, base) ?? theme.accent,
    text: resolveColour(content.defaults.textColor, base) ?? theme.text,
    muted: theme.muted,
  };
}

const LINE_HEIGHT: Record<string, number> = { tight: 1.2, relaxed: 1.65, loose: 1.9 };
const LETTER_SPACING: Record<string, string> = { tight: "-0.01em", wide: "0.04em", wider: "0.1em" };
const SHADOW: Record<string, string> = { subtle: "0 1px 3px rgba(17,24,39,0.14)", medium: "0 4px 14px rgba(17,24,39,0.18)" };

/** An element's shared options as CSS. */
export function styleCss(style: FieldValues, palette: Palette): CSSProperties {
  const colour = (value: unknown) => (typeof value === "string" ? resolveColour(value, palette) : undefined);
  const number = (value: unknown) => (typeof value === "number" ? value : 0);
  const css: CSSProperties = {};
  if (colour(style.textColor)) css.color = colour(style.textColor);
  if (colour(style.backgroundColor)) css.background = colour(style.backgroundColor);
  if ("paddingTop" in style) css.padding = `${number(style.paddingTop)}pt ${number(style.paddingRight)}pt ${number(style.paddingBottom)}pt ${number(style.paddingLeft)}pt`;
  if ("spaceAbove" in style) css.marginTop = `${number(style.spaceAbove)}pt`;
  if ("spaceBelow" in style) css.marginBottom = `${number(style.spaceBelow)}pt`;
  if (number(style.borderWidth) > 0) {
    const sides = Array.isArray(style.borderSides) ? (style.borderSides as string[]) : [];
    const line = `${number(style.borderWidth)}pt ${style.borderStyle || "solid"} ${colour(style.borderColor) ?? "#d1d5db"}`;
    if (sides.includes("top")) css.borderTop = line;
    if (sides.includes("right")) css.borderRight = line;
    if (sides.includes("bottom")) css.borderBottom = line;
    if (sides.includes("left")) css.borderLeft = line;
  }
  if (number(style.borderRadius) > 0) css.borderRadius = `${number(style.borderRadius)}pt`;
  if (style.width && style.width !== "100") css.width = `${style.width}%`;
  if (number(style.maxWidth) > 0) css.maxWidth = `${number(style.maxWidth)}mm`;
  if (number(style.minHeight) > 0) css.minHeight = `${number(style.minHeight)}mm`;
  if (style.align === "center" || style.align === "right") {
    css.textAlign = style.align;
    if (css.width || css.maxWidth) {
      css.marginLeft = style.align === "center" ? "auto" : "auto";
      css.marginRight = style.align === "center" ? "auto" : 0;
    }
  }
  if (style.verticalAlign === "middle") Object.assign(css, { marginTop: "auto", marginBottom: "auto" });
  if (style.verticalAlign === "bottom") css.marginTop = "auto";
  if (typeof style.shadow === "string" && SHADOW[style.shadow]) css.boxShadow = SHADOW[style.shadow];
  if (style.fontFamily && FONT_STACKS[style.fontFamily as string]) css.fontFamily = FONT_STACKS[style.fontFamily as string];
  if (style.fontSize && FONT_SIZE_PT[style.fontSize as string]) css.fontSize = `${FONT_SIZE_PT[style.fontSize as string]}pt`;
  if (style.fontWeight) css.fontWeight = Number(style.fontWeight);
  if (style.italic) css.fontStyle = "italic";
  if (style.underline) css.textDecoration = "underline";
  if (style.lineHeight && LINE_HEIGHT[style.lineHeight as string]) css.lineHeight = LINE_HEIGHT[style.lineHeight as string];
  if (style.letterSpacing && LETTER_SPACING[style.letterSpacing as string]) css.letterSpacing = LETTER_SPACING[style.letterSpacing as string];
  if (style.textTransform) css.textTransform = style.textTransform as CSSProperties["textTransform"];
  if (colour(style.linkColor) || style.linkUnderline === false) {
    (css as Record<string, string>)["--link-colour"] = colour(style.linkColor) ?? "inherit";
    (css as Record<string, string>)["--link-line"] = style.linkUnderline === false ? "none" : "underline";
  }
  return css;
}

export function baseCss(content: TemplateContent, palette: Palette): string {
  const font = FONT_STACKS[content.defaults.fontFamily] ?? FONT_STACKS.theme;
  const size = FONT_SIZE_PT[content.defaults.fontSize] ?? 10.5;
  const background = resolveColour(content.page.background, palette) ?? "#ffffff";
  const width = content.defaults.contentWidth === "full" ? "100%" : `${content.defaults.contentWidth}%`;
  const [marginTop, marginRight, marginBottom, marginLeft] = marginsFor(content);
  return `
  :root { --accent: ${palette.accent}; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: ${font}; font-size: ${size}pt; line-height: 1.45; color: ${palette.text}; background: ${background}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .doc { width: ${width}; margin: 0 auto; }
  .doc-preview { padding: ${marginTop}mm ${marginRight}mm ${marginBottom}mm ${marginLeft}mm; position: relative; }
  .doc-preview > .doc-body { position: relative; z-index: 1; }
  .doc-preview > .art-behind { position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; }
  .doc-preview > .art-front { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
  .el { position: relative; }
  .el a { color: var(--link-colour, ${palette.accent}); text-decoration: var(--link-line, underline); }
  .el p { margin: 0 0 0.5em; }
  .el p:last-child { margin-bottom: 0; }
  .el ul, .el ol { margin: 0 0 0.5em; padding-left: 1.4em; }
  .el blockquote { margin: 0 0 0.5em; padding-left: 10pt; border-left: 3pt solid ${palette.accent}; color: ${palette.muted}; }
  .el h1, .el h2, .el h3 { margin: 0 0 0.35em; line-height: 1.2; }
  .watermark { position: fixed; top: 40%; left: 0; right: 0; text-align: center; font-size: 90pt; font-weight: 800; color: rgba(17,24,39,0.06); transform: rotate(-20deg); pointer-events: none; }
  .accent { color: ${palette.accent}; }
  h2.section-title { font-size: 11pt; margin: 0 0 6px; color: ${palette.accent}; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.04em; color: #fff; background: ${palette.accent}; padding: 6px 8px; }
  td { padding: 7px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  table.plain th { background: transparent; color: ${palette.muted}; border-bottom: 2px solid ${palette.accent}; }
  table.striped tbody tr:nth-child(even) td { background: #f9fafb; }
  table.no-lines td { border-bottom: none; }
  table.grid-lines td { border: 1px solid #e5e7eb; }
  .num { text-align: right; white-space: nowrap; }
  .muted { color: ${palette.muted}; }
  .small { font-size: 0.86em; }
  .box { border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px 12px; }
  .text { white-space: pre-line; }
  .avoid { break-inside: avoid; }
  .columns { display: flex; }
  .columns > .column { display: flex; flex-direction: column; min-width: 0; }
  .page-break { break-after: page; height: 0; }
  .doc-preview .page-break { break-after: auto; border-top: 1px dashed #9ca3af; margin: 12pt 0; height: 0; }
  @media (max-width: 600px) {
    .columns.stack { flex-direction: column; }
    .button.full-mobile { display: block !important; text-align: center; }
    .doc-preview { padding: 16px 12px; }
    table { font-size: 0.9em; }
    th, td { padding-left: 4px; padding-right: 4px; }
  }
  .empty-hint { color: #9ca3af; font-style: italic; font-size: 9pt; border: 1px dashed #d1d5db; padding: 8pt; text-align: center; }
  `;
}

/** Rich text JSON as React elements, placeholders filled. */
export function richText(doc: RichDoc | RichNode | undefined, fill: (text: string) => string, palette: Palette): ReactNode {
  if (!doc) return null;
  const draw = (node: RichNode, key: number): ReactNode => {
    const children = (node.content ?? []).map((child, index) => draw(child, index));
    const align = node.attrs?.textAlign ? { textAlign: node.attrs.textAlign as CSSProperties["textAlign"] } : undefined;
    switch (node.type) {
      case "doc":
        return <>{children}</>;
      case "paragraph":
        return children.length ? <p key={key} style={align}>{children}</p> : <p key={key} style={align}>&nbsp;</p>;
      case "heading": {
        const level = node.attrs?.level ?? 2;
        return level === 1 ? <h1 key={key} style={align}>{children}</h1> : level === 3 ? <h3 key={key} style={align}>{children}</h3> : <h2 key={key} style={align}>{children}</h2>;
      }
      case "bulletList":
        return <ul key={key}>{children}</ul>;
      case "orderedList":
        return <ol key={key}>{children}</ol>;
      case "listItem":
        return <li key={key}>{children}</li>;
      case "blockquote":
        return <blockquote key={key}>{children}</blockquote>;
      case "hardBreak":
        return <br key={key} />;
      case "placeholder":
        return <span key={key}>{fill(`{${node.attrs?.name ?? ""}}`)}</span>;
      case "text": {
        let out: ReactNode = fill(node.text ?? "");
        for (const mark of node.marks ?? []) {
          if (mark.type === "bold") out = <strong>{out}</strong>;
          else if (mark.type === "italic") out = <em>{out}</em>;
          else if (mark.type === "underline") out = <u>{out}</u>;
          else if (mark.type === "textStyle" && mark.attrs?.color) out = <span style={{ color: resolveColour(mark.attrs.color, palette) }}>{out}</span>;
          else if (mark.type === "link" && mark.attrs?.href) out = <a href={mark.attrs.href}>{out}</a>;
        }
        return <span key={key}>{out}</span>;
      }
    }
  };
  return draw(doc as RichNode, 0);
}

export interface DrawInput<Data> {
  content: TemplateContent;
  elements: ElementDef<Data>[];
  theme: RenderTheme;
  values: PlaceholderValues;
  data: Data;
  format: "pdf" | "html";
  /** The editor's preview: empty states shown, the selected element outlined. */
  preview?: boolean;
  /** Added after the template's own elements (the signing certificate). */
  after?: ReactNode;
  title: string;
  watermark?: string | null;
  /** Page art with its pictures ready (drawn into the HTML; the PDF gets it from render.ts). */
  art?: DrawnArt[];
}

/** The template's body, without the page around it (also used inside columns). */
function DrawNodes<Data>({ nodes, input, palette }: { nodes: ElementNode[]; input: DrawInput<Data>; palette: Palette }) {
  const byType = new Map(input.elements.map((element) => [element.type, element]));
  const fill = (text: string) => fillText(text, input.values, { keepUnknown: !!input.preview });
  return (
    <>
      {nodes.map((node) => {
        const definition = byType.get(node.type);
        if (!definition) return null;
        if (node.showIn === "pdf" && input.format !== "pdf" && !input.preview) return null;
        if (node.showIn === "online" && input.format === "pdf") return null;
        if (node.showWhen && !hasValue(input.values, node.showWhen) && !input.preview) return null;
        const options = cleanFields(definition.fields, node.options);
        const style = cleanFields(styleFieldsFor(definition.styleGroups), node.style);
        const body = definition.render({
          node,
          options,
          values: input.values,
          data: input.data,
          theme: input.theme,
          fill,
          rich: (doc) => richText(doc, fill, palette),
          colour: (value) => resolveColour(value, palette),
          children: (children) => <DrawNodes nodes={children} input={input} palette={palette} />,
          format: input.format,
          preview: !!input.preview,
        });
        if (body == null || body === false) return null;
        return (
          <div key={node.id} className={`el el-${node.type.replace(/\./g, "-")}`} data-element={input.preview ? node.id : undefined} style={styleCss(style, palette)}>
            {body}
          </div>
        );
      })}
    </>
  );
}

export function TemplateDocument<Data>(input: DrawInput<Data>) {
  const palette = paletteFor(input.content, input.theme);
  const previewCss = input.preview
    ? `[data-element] { cursor: pointer; } [data-element]:hover { outline: 1px dashed ${palette.accent}55; outline-offset: 2px; } [data-element].selected { outline: 2px solid ${palette.accent}; outline-offset: 2px; }`
    : "";
  return (
    <html lang="en-AU">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{input.title}</title>
        <style dangerouslySetInnerHTML={{ __html: baseCss(input.content, palette) + previewCss }} />
      </head>
      <body>
        {input.watermark && <div className="watermark">{input.watermark}</div>}
        {input.format === "html" ? (
          // Page art drawn into the page here; on the PDF it's laid under or over each page instead (render.ts).
          <div className="doc doc-preview">
            {!!input.art?.some((art) => art.layer !== "front") && <div className="art-behind" dangerouslySetInnerHTML={{ __html: artImages(input.art.filter((art) => art.layer !== "front")) }} />}
            <div className="doc-body">
              <DrawNodes nodes={input.content.body} input={input} palette={palette} />
              {input.after}
            </div>
            {!!input.art?.some((art) => art.layer === "front") && <div className="art-front" dangerouslySetInnerHTML={{ __html: artImages(input.art.filter((art) => art.layer === "front")) }} />}
          </div>
        ) : (
          <div className="doc">
            <DrawNodes nodes={input.content.body} input={input} palette={palette} />
            {input.after}
          </div>
        )}
      </body>
    </html>
  );
}

/** The page margins, made deeper where page art keeps text clear of it. */
export function marginsFor(content: TemplateContent): [number, number, number, number] {
  return marginsWithArt(MARGINS_MM[content.page.margins] ?? MARGINS_MM.normal!, content.page.art ?? []);
}

/** Puppeteer page settings for a template: size, margins, the footer and its page art. */
export function pdfPageFor(content: TemplateContent, footerText: string, art: DrawnArt[] = [], palette?: Palette) {
  return {
    format: content.page.size,
    landscape: content.page.orientation === "landscape",
    marginsMm: marginsFor(content),
    footer: footerText,
    pageNumbers: content.footer.pageNumbers,
    ...(art.length
      ? { art: { page: pageSizeMm(content.page.size, content.page.orientation), background: (palette && resolveColour(content.page.background, palette)) || "#ffffff", items: art } }
      : {}),
  };
}
