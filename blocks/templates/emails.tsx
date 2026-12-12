// Email templates (docs/templates-block.md "Email templates"): drawing a
// business's design for an email, for sending (composeEmail, called by the
// app's mail pipeline for every business email that names a template), for
// the editor's preview, and for "Send a test email to me".

import "server-only";
import juice from "juice";
import { app, badRequest, notFound, requireCompany, type EmailTemplateUse, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { cleanContent, cleanFields } from "./content";
import { chooseTemplate, elementsFor, renderTheme, shapesFor, sharedValues, systemContext, typeParts } from "./documents";
import { EmailDocument } from "./email-renderer";
import { cleanValues, embedPictures, singleQuotesInStyles, fallbackDetailsLine, missingDetails, textFromHtml, type BusinessDetails, type InlinePicture } from "./email-rules";
import { fillText } from "./placeholders";
import { SIGNATURE_TOKEN, asksForSignature, insertSignature, markTypedSignature, type FrozenSignature } from "./signature-rules";
import { toHtml } from "./render";
import type { FieldValues, PlaceholderValues, RenderTheme, TemplateContent } from "./types";

/**
 * CSS onto the elements. Google Fonts' <link> stays as it is (juice would
 * otherwise try to fetch it and fold it in), and @font-face rules go: they
 * only exist for the preview.
 */
const JUICE = { preserveMediaQueries: true, preserveFontFaces: false, removeStyleTags: true, applyWidthAttributes: true, applyHeightAttributes: false, applyLinkTags: false, removeLinkTags: false } as const;

interface DrawRequest {
  companyId: string;
  docType: string;
  content: unknown;
  settings: unknown;
  values: PlaceholderValues;
  preview: boolean;
  /** Whose signature {signature} and the Signature element show (signatures.ts). */
  signature: FrozenSignature | null;
}

interface DrawnEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
  /** Business details Branding has that this email doesn't show. */
  missing: string[];
}

const business = (theme: RenderTheme): BusinessDetails => ({ name: theme.companyName, phone: theme.phone, email: theme.email, address: theme.address });

async function drawEmail(request: DrawRequest): Promise<DrawnEmail> {
  const parts = await typeParts(request.docType);
  if (parts.kind !== "email") throw notFound("That isn't an email");
  const content: TemplateContent = cleanContent(request.content, shapesFor(parts));
  const settingFields = parts.settings ? await parts.settings(systemContext(request.companyId, null)) : [];
  const settings: FieldValues = cleanFields(settingFields, request.settings);
  const theme = await renderTheme(request.companyId, content, parts, { preview: request.preview, email: true });
  const hasSignature = !!request.signature?.html;
  // {signature} typed in the Message box is drawn like the template's own.
  const values: PlaceholderValues = { ...(await sharedValues(request.companyId, theme, null)), signature: hasSignature ? SIGNATURE_TOKEN : null, ...markTypedSignature(request.values, hasSignature) };
  const fill = (text: string) => fillText(text, values, { keepUnknown: request.preview }).replace(/\s+/g, " ").trim();
  const subject = fill(String(settings.subject ?? ""));
  const preheader = fill(String(settings.preheader ?? ""));
  const draw = async (after?: string) =>
    insertSignature(
      await toHtml(
      EmailDocument({
        content,
        elements: elementsFor(parts),
        theme,
        values,
        data: values,
        preview: request.preview,
        subject,
        preheader,
        after: after ? <p className="small muted" style={{ margin: "18px 0 0", paddingTop: 12, borderTop: "1px solid #e5e7eb" }}>{after}</p> : undefined,
      }),
      ),
      request.signature?.html ?? null,
    );
  let html = await draw();
  let text = textFromHtml(html);
  const missing = missingDetails(text, business(theme));
  // Send-time safety net: a client always gets the business's details, even
  // if the template (or Branding) changed since it was checked.
  if (missing.length && !request.preview) {
    html = await draw(fallbackDetailsLine(business(theme)));
    text = textFromHtml(html);
  }
  return { subject, preheader, html, text, missing };
}

export interface ComposedEmail {
  subject: string | null;
  text: string;
  html: string;
  /** Pictures shown inside the email (the logo). */
  pictures: InlinePicture[];
  templateVersionId: string;
}

/**
 * A business email drawn from its template: the business's default for this
 * email type (copied from the starter the first time). Null when the type
 * isn't an email Grid knows, so the Block's own words go instead.
 */
export async function composeEmail(companyId: string, use: EmailTemplateUse, getSignature: () => Promise<FrozenSignature | null> = async () => null): Promise<ComposedEmail | null> {
  const definition = app().registry.documentType(use.type);
  if (!definition || definition.kind !== "email") return null;
  const template = await chooseTemplate(companyId, use.type);
  // The signature is only drawn when the template or a typed message asks for it.
  const asks = /"type":"signature"|\{signature[|}]/.test(JSON.stringify(template.content)) || Object.values(use.values).some((value) => typeof value === "string" && asksForSignature(value));
  const signature = asks ? await getSignature() : null;
  const drawn = await drawEmail({ companyId, docType: use.type, content: template.content, settings: template.settings, values: cleanValues(use.values), preview: false, signature });
  // Most email apps drop <style>: every rule goes onto the elements (media queries stay for phones).
  const inlined = juice(singleQuotesInStyles(drawn.html), JUICE);
  const { html, pictures } = embedPictures(inlined);
  return { subject: drawn.subject || null, text: drawn.text, html, pictures, templateVersionId: template.versionId };
}

/** The editor's preview of an email: sample details, the subject and preview line, what it's missing. */
export async function previewEmail(ctx: RequestContext, input: { docType: string; content: unknown; settings?: unknown }) {
  const companyId = requireCompany(ctx);
  const parts = await typeParts(input.docType);
  // {signature} shows the signature of whoever is looking.
  const signature = await (await import("./signatures")).freezeSignature(companyId, { userId: ctx.userId }).catch(() => null);
  const drawn = await drawEmail({ companyId, docType: input.docType, content: input.content, settings: input.settings ?? {}, values: parts.sample() as PlaceholderValues, preview: true, signature });
  const company = await db.company.findUnique({ where: { id: companyId }, select: { name: true } });
  return { html: drawn.html, email: { from: company?.name ?? "", subject: drawn.subject, preheader: drawn.preheader, text: drawn.text, missing: drawn.missing } };
}

/** Send a test email to me: the template as it is in the editor, with sample details. */
export async function sendTestEmail(ctx: RequestContext, templateId: string, input: { content: unknown; settings?: unknown }) {
  const companyId = requireCompany(ctx);
  const template = await db.docTemplate.findFirst({ where: { id: templateId, companyId, deletedAt: null } });
  if (!template) throw notFound("That template isn't there any more");
  const parts = await typeParts(template.docType);
  // A signature design: an email showing the signature, filled in with my details.
  if (parts.kind === "signature") return (await import("./signatures")).sendSignatureTest(ctx, { content: input.content });
  if (parts.kind !== "email" || !ctx.enabledBlocks.has(app().registry.documentType(template.docType)?.blockId ?? "")) throw notFound("That isn't an email");
  const user = await db.user.findUnique({ where: { id: ctx.userId }, select: { email: true, name: true } });
  if (!user?.email) throw badRequest("Your account has no email address to send it to");
  if (!(await app().mail.configured({ companyId }))) throw badRequest("Email isn't set up yet (Settings › Domain & mail server, or the server's Settings › Email).");
  const values = { ...(parts.sample() as PlaceholderValues), sender_name: user.name, sender_email: user.email };
  const signature = await (await import("./signatures")).freezeSignature(companyId, { userId: ctx.userId }).catch(() => null);
  const drawn = await drawEmail({ companyId, docType: template.docType, content: input.content, settings: input.settings ?? {}, values, preview: false, signature });
  const inlined = juice(singleQuotesInStyles(drawn.html), JUICE);
  const { html, pictures } = embedPictures(inlined);
  await app().mail.send({ to: user.email, subject: `Test: ${drawn.subject || parts.name}`, text: drawn.text, html, attachments: pictures }, { companyId });
  return { sentTo: user.email };
}
