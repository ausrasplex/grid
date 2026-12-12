// An email template drawn as an email (docs/templates-block.md "Email
// templates"): a centred 600 px card on a background, each element in its
// own table row. The CSS here is turned into inline styles before sending
// (emails.ts), because most email apps throw <style> away. The editor's
// preview uses this HTML as it is, so tapping an element still picks it.

import type { CSSProperties, ReactNode } from "react";
import { cleanFields, resolveColour, styleFieldsFor } from "./content";
import { fontStack } from "./fonts-rules";
import { EmailTable } from "./elements/email";
import { fillText, hasValue } from "./placeholders";
import { FONT_SIZE_PX, paletteFor, richText, styleCss, type Palette } from "./renderer";
import type { ElementDef, ElementNode, PlaceholderValues, RenderTheme, TemplateContent } from "./types";

/** How wide the email's card is. Every email app shows 600 px well. */
export const EMAIL_WIDTH = 600;

export function emailCss(content: TemplateContent, palette: Palette): string {
  const font = fontStack(content.defaults.fontFamily, palette.fontCategories);
  const size = FONT_SIZE_PX[content.defaults.fontSize] ?? 15;
  return `
  body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
  table { border-collapse: collapse; }
  img { border: 0; outline: none; text-decoration: none; }
  .email-body { font-family: ${font}; font-size: ${size}px; line-height: 1.55; color: ${palette.text}; }
  .email-body td { font-family: ${font}; }
  .email-body p { margin: 0 0 12px; }
  .email-body p:last-child { margin-bottom: 0; }
  .email-body h1, .email-body h2, .email-body h3 { margin: 0 0 8px; line-height: 1.25; }
  .email-body ul, .email-body ol { margin: 0 0 12px; padding-left: 22px; }
  .email-body blockquote { margin: 0 0 12px; padding-left: 12px; border-left: 3px solid ${palette.accent}; color: ${palette.muted}; }
  .email-body a { color: ${palette.accent}; }
  .muted { color: ${palette.muted}; }
  .small { font-size: 12px; line-height: 1.55; }
  .empty-hint { color: #9ca3af; font-style: italic; font-size: 12px; border: 1px dashed #d1d5db; padding: 10px; text-align: center; }
  @media only screen and (max-width: 620px) {
    .email-card { width: 100% !important; }
    .email-pad { padding: 20px 16px !important; }
    .stack .column { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; padding-bottom: 12px !important; }
    .full-mobile { width: 100% !important; }
    .full-mobile a { display: block !important; }
  }
  `;
}

export interface EmailDrawInput<Data> {
  content: TemplateContent;
  elements: ElementDef<Data>[];
  theme: RenderTheme;
  values: PlaceholderValues;
  data: Data;
  /** The editor's preview: empty states shown, elements can be tapped. */
  preview?: boolean;
  /** The email's subject (the page title). */
  subject: string;
  /** The grey line after the subject in the inbox. */
  preheader: string;
  /** Added under the template's elements (a missing business detail, see emails.ts). */
  after?: ReactNode;
}

/** An element's spacing goes on the row, the rest on the cell inside. */
function splitSpacing(css: CSSProperties) {
  const { marginTop, marginBottom, marginLeft: _left, marginRight: _right, ...inner } = css;
  return { outer: { paddingTop: marginTop, paddingBottom: marginBottom } as CSSProperties, inner };
}

export function EmailNodes<Data>({ nodes, input, palette }: { nodes: ElementNode[]; input: EmailDrawInput<Data>; palette: Palette }): ReactNode {
  const byType = new Map(input.elements.map((element) => [element.type, element]));
  const fill = (text: string) => fillText(text, input.values, { keepUnknown: !!input.preview });
  const rows = nodes.flatMap((node) => {
    const definition = byType.get(node.type);
    if (!definition) return [];
    if (node.showWhen && !hasValue(input.values, node.showWhen) && !input.preview) return [];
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
      children: (children) => <EmailNodes nodes={children} input={input} palette={palette} />,
      format: "email",
      preview: !!input.preview,
    });
    if (body == null || body === false) return [];
    const { outer, inner } = splitSpacing(styleCss(style, palette, "email"));
    const align = style.align === "center" || style.align === "right" ? style.align : undefined;
    return [
      <tr key={node.id}>
        <td data-element={input.preview ? node.id : undefined} style={outer}>
          <EmailTable>
            <tr>
              <td align={align} style={inner}>
                {body}
              </td>
            </tr>
          </EmailTable>
        </td>
      </tr>,
    ];
  });
  return rows.length ? <EmailTable>{rows}</EmailTable> : null;
}

export function EmailDocument<Data>(input: EmailDrawInput<Data>) {
  const palette = paletteFor(input.content, input.theme);
  const background = resolveColour(input.content.page.background, palette) ?? "#f3f4f6";
  const previewCss = input.preview
    ? `[data-element] { cursor: pointer; } [data-element]:hover { outline: 1px dashed ${palette.accent}55; outline-offset: 2px; } [data-element].selected { outline: 2px solid ${palette.accent}; outline-offset: 2px; }`
    : "";
  return (
    <html lang="en-AU">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="x-apple-disable-message-reformatting" />
        <meta name="color-scheme" content="light" />
        <title>{input.subject}</title>
        {/* Google Fonts for email apps that load them (Apple Mail, iPhone); the rest use the fallback. */}
        {input.theme.fonts?.links.map((link) => <link key={link} rel="stylesheet" href={link} />)}
        {/* The preview draws the real files; a sent email has only the links above. */}
        {input.preview && input.theme.fonts?.css && <style dangerouslySetInnerHTML={{ __html: input.theme.fonts.css }} />}
        <style dangerouslySetInnerHTML={{ __html: emailCss(input.content, palette) + previewCss }} />
      </head>
      <body style={{ margin: 0, padding: 0, background }}>
        {/* The preheader: shown after the subject in the inbox, hidden in the email. */}
        {input.preheader && (
          <div className="preheader" style={{ display: "none", maxHeight: 0, overflow: "hidden", opacity: 0, fontSize: 1, lineHeight: "1px", color: background }}>
            {input.preheader}
            {" ‌".repeat(60)}
          </div>
        )}
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ background, width: "100%" }}>
          <tbody>
            <tr>
              <td align="center" style={{ padding: "24px 10px" }}>
                <table role="presentation" className="email-card" width={EMAIL_WIDTH} cellPadding={0} cellSpacing={0} border={0} style={{ width: EMAIL_WIDTH, maxWidth: "100%", background: "#ffffff", borderRadius: 8 }}>
                  <tbody>
                    <tr>
                      <td className="email-pad email-body" style={{ padding: "28px 32px", textAlign: "left" }}>
                        <EmailNodes nodes={input.content.body} input={input} palette={palette} />
                        {input.after}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  );
}
