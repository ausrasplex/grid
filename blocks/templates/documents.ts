// Document templates (docs/templates-block.md "Template editor"): which
// template a document uses, its starters, drawing it to HTML and PDF, and
// everything the editor screen does. Document types come from the Blocks
// that register them (BlockDefinition.documentTypes).

import "server-only";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import type { ReactNode } from "react";
import { app, badRequest, conflict, forbidden, notFound, requireCompany, type RequestContext } from "@grid/core";
import { attachFile, audit, cacheRoot, db, DbNull, getRenderingSettings, openStoredFile, pageDpi, pdfLongestSideInches, renderPdfPages, type Prisma, type Tx } from "@grid/db";
import { cleanContent, cleanFields, defaultContent, textsIn, walk, type ElementShape } from "./content";
import { emailElements } from "./elements/email";
import { genericElements } from "./elements/generic";
import { drawnSignatureElement, signatureElement } from "./elements/signature";
import { SIGNATURE_DOC_TYPE, SIGNATURE_PLACEHOLDER_DEF, SIGNATURE_TOKEN, insertSignature, type FrozenSignature } from "./signature-rules";
import { FOOTER_PLACEHOLDERS, SHARED_PLACEHOLDERS, fillText, unknownPlaceholders } from "./placeholders";
import { pdfPageFor, TemplateDocument } from "./renderer";
import { renderPdf, toHtml } from "./render";
import { themeFor } from "./service";
import { emailContent } from "./email-types";
import type { DocumentTypeParts, ElementDef, ElementMeta, FieldDef, FieldValues, PlaceholderValues, RenderTheme, TemplateContent } from "./types";

const MOD = "templates";

// ---------------------------------------------------------------------
// Document types
// ---------------------------------------------------------------------

const loaded = new Map<string, Promise<DocumentTypeParts>>();

/** "signature": a signature design (Settings › Emails › Signatures), drawn with the email elements. */
export type TemplateKind = "document" | "email" | "signature";

/** A document type's parts (placeholders, elements, starters…), loaded once. */
export async function typeParts(docType: string): Promise<DocumentTypeParts & { id: string; name: string; permission?: string; kind: TemplateKind }> {
  const definition = app().registry.documentType(docType);
  if (!definition) throw notFound("There's no document type like that");
  if (!loaded.has(docType)) {
    const loading = definition.load().then((parts) => parts as DocumentTypeParts);
    loading.catch(() => loaded.delete(docType));
    loaded.set(docType, loading);
  }
  return { ...(await loaded.get(docType)!), id: definition.id, name: definition.name, permission: definition.permission, kind: definition.kind ?? "document" };
}

type KindedParts = DocumentTypeParts & { kind?: TemplateKind };

/** Email elements a signature design can't use: they're about the email it goes in. */
const NOT_IN_SIGNATURES = new Set(["email.message", "email.code", "email.header"]);

/**
 * Generic elements (the email set for emails and signature designs), the
 * Signature element (not in a signature itself), then the document type's own.
 */
export function elementsFor(parts: KindedParts): ElementDef[] {
  if (parts.kind === "signature") return [...emailElements.filter((element) => !NOT_IN_SIGNATURES.has(element.type)), drawnSignatureElement as ElementDef, ...(parts.elements as ElementDef[])];
  return [...(parts.kind === "email" ? emailElements : genericElements), signatureElement, ...(parts.elements as ElementDef[])];
}

/** Placeholders every template of this kind has: the business's, and {signature} (not inside a signature). */
export const sharedPlaceholdersFor = (kind: TemplateKind | undefined) => (kind === "signature" ? SHARED_PLACEHOLDERS : [...SHARED_PLACEHOLDERS, SIGNATURE_PLACEHOLDER_DEF]);

export const shapesFor = (parts: KindedParts): ElementShape[] =>
  elementsFor(parts).map((element) => ({ type: element.type, fields: element.fields, styleGroups: element.styleGroups, slots: element.container?.slots, single: element.single }));

/** Document types (or email types) the person can make templates for (their Block is on). */
export function documentTypesFor(ctx: RequestContext, kind: TemplateKind = "document") {
  return app()
    .registry.documentTypesFor(ctx.enabledBlocks)
    .filter((documentType) => (documentType.kind ?? "document") === kind)
    .map((documentType) => ({ id: documentType.id, name: documentType.name }));
}

// ---------------------------------------------------------------------
// Starters and choosing a template
// ---------------------------------------------------------------------

type Client = Tx;

/**
 * Copies a document type's starters into the business, once each (a starter
 * someone deleted isn't copied again). The first default starter becomes
 * the default when there isn't one.
 */
export async function ensureStarters(companyId: string, docType: string, userId: string | null = null): Promise<void> {
  const parts = await typeParts(docType);
  const existing = await db.docTemplate.findMany({ where: { companyId, docType }, select: { starterKey: true, isDefault: true, deletedAt: true } });
  const copied = new Set(existing.map((template) => template.starterKey).filter(Boolean));
  const missing = parts.starters.filter((starter) => !copied.has(starter.key));
  if (!missing.length) return;
  const shapes = shapesFor(parts);
  const settingsFields = parts.settings ? await parts.settings(systemContext(companyId, userId)).catch(() => []) : [];
  let hasDefault = existing.some((template) => template.isDefault && !template.deletedAt);
  // Two requests at once both copying: the second hits the unique starterKey and stops.
  await db.$transaction(async (tx) => {
    for (const starter of missing) {
      const makeDefault = !hasDefault && !!starter.isDefault;
      if (makeDefault) hasDefault = true;
      const template = await tx.docTemplate.create({
        data: { companyId, docType, name: starter.name, description: starter.description, starterKey: starter.key, isDefault: makeDefault, createdById: userId },
      });
      const version = await tx.docTemplateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          content: cleanContent(starter.content, shapes) as unknown as Prisma.InputJsonValue,
          settings: cleanFields(settingsFields, starter.settings ?? {}) as Prisma.InputJsonValue,
          note: "Starter",
          createdById: userId,
        },
      });
      await tx.docTemplate.update({ where: { id: template.id }, data: { currentVersionId: version.id } });
    }
    // Starters made by an older Grid may have left no default.
    if (!hasDefault) {
      const first = await tx.docTemplate.findFirst({ where: { companyId, docType, deletedAt: null }, orderBy: { createdAt: "asc" } });
      if (first) await tx.docTemplate.update({ where: { id: first.id }, data: { isDefault: true } });
    }
  });
}

/** A request context for work done without a person (starters, rendering for a client's link). */
export function systemContext(companyId: string, userId: string | null): RequestContext {
  return { userId: userId ?? "", companyId, permissions: new Set(), enabledBlocks: new Set(app().registry.blocks.map((block) => block.id)), solo: true } as unknown as RequestContext;
}

export interface ChosenTemplate {
  templateId: string;
  name: string;
  versionId: string;
  versionNumber: number;
  content: TemplateContent;
  settings: FieldValues;
}

async function chosenFrom(templateId: string, companyId: string): Promise<ChosenTemplate | null> {
  const template = await db.docTemplate.findFirst({ where: { id: templateId, companyId, deletedAt: null } });
  if (!template?.currentVersionId) return null;
  const version = await db.docTemplateVersion.findUniqueOrThrow({ where: { id: template.currentVersionId } });
  return { templateId: template.id, name: template.name, versionId: version.id, versionNumber: version.number, content: version.content as unknown as TemplateContent, settings: (version.settings ?? {}) as FieldValues };
}

/**
 * The template to use: the first of the ids given that still exists (the
 * record's own choice, then e.g. the client's), else the business's default.
 */
export async function chooseTemplate(companyId: string, docType: string, preferred: (string | null | undefined)[] = []): Promise<ChosenTemplate> {
  await ensureStarters(companyId, docType);
  for (const id of preferred) {
    if (!id) continue;
    const chosen = await chosenFrom(id, companyId);
    if (chosen && (await db.docTemplate.count({ where: { id, docType } }))) return chosen;
  }
  const fallback = (await db.docTemplate.findFirst({ where: { companyId, docType, deletedAt: null, isDefault: true } })) ?? (await db.docTemplate.findFirst({ where: { companyId, docType, deletedAt: null }, orderBy: { createdAt: "asc" } }));
  if (!fallback) throw notFound("This business has no templates for that document");
  return (await chosenFrom(fallback.id, companyId))!;
}

/** A saved version (a sent document's), even if its template has since been deleted. */
export async function templateVersion(companyId: string, versionId: string): Promise<ChosenTemplate | null> {
  const version = await db.docTemplateVersion.findUnique({ where: { id: versionId }, include: { template: true } });
  if (!version || version.template.companyId !== companyId) return null;
  return { templateId: version.templateId, name: version.template.name, versionId: version.id, versionNumber: version.number, content: version.content as unknown as TemplateContent, settings: (version.settings ?? {}) as FieldValues };
}

/** Templates to pick from on a record (a quote's Template box). */
export async function templateChoices(companyId: string, docType: string) {
  await ensureStarters(companyId, docType);
  return db.docTemplate.findMany({ where: { companyId, docType, deletedAt: null }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true, isDefault: true } });
}

// ---------------------------------------------------------------------
// Drawing a document
// ---------------------------------------------------------------------

async function dataUrlFor(fileId: string, companyId: string): Promise<string | null> {
  const file = await db.storedFile.findFirst({ where: { id: fileId, companyId, purgedAt: null } });
  if (!file || !file.mime.startsWith("image/")) return null;
  // Photos as their display copy; PNG and WebP pictures as they are, keeping see-through backgrounds.
  const { stream, mime } = await openStoredFile(file, file.mime === "image/jpeg" ? "display" : "original");
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return `data:${mime};base64,${Buffer.concat(chunks).toString("base64")}`;
}

/** Picture ids the template's image fields use. */
function imageIds(content: TemplateContent, parts: DocumentTypeParts): string[] {
  const byType = new Map(elementsFor(parts).map((element) => [element.type, element]));
  const ids = new Set<string>();
  walk(content.body, (node) => {
    for (const field of byType.get(node.type)?.fields ?? []) {
      const value = node.options[field.key];
      if (field.kind === "image" && typeof value === "string" && value && value !== "logo") ids.add(value);
    }
  });
  return [...ids];
}

/** `preview`: the editor's preview, which loads font files from the server instead of carrying them (they can be megabytes). */
export async function renderTheme(companyId: string, content: TemplateContent, parts: DocumentTypeParts, options: { preview?: boolean; email?: boolean } = {}): Promise<RenderTheme> {
  const theme = await themeFor(companyId);
  const images: Record<string, string> = {};
  for (const id of imageIds(content, parts)) {
    const url = await dataUrlFor(id, companyId).catch(() => null);
    if (url) images[id] = url;
  }
  return {
    companyName: theme.companyName,
    logoDataUrl: theme.logoDataUrl,
    accent: theme.accentColor,
    text: "#111827",
    muted: "#6b7280",
    phone: theme.phone,
    email: theme.email,
    address: theme.address,
    website: theme.website,
    licenceLabel: theme.licenceLabel,
    licenceNumber: theme.licenceNumber,
    footerText: theme.footerText,
    images,
    // Custom fonts it uses (docs/templates-block.md "Fonts"): the files inside the HTML, never fetched.
    fonts: await (await import("./fonts")).renderFonts(content, { preview: !!options.preview, email: !!options.email }),
  };
}

/** The business's own placeholders (a document type's values can replace them: a quote's ABN). */
export async function sharedValues(companyId: string, theme: RenderTheme, generatedBy: string | null): Promise<PlaceholderValues> {
  const company = await db.company.findUnique({ where: { id: companyId }, select: { abn: true } });
  return {
    company_name: theme.companyName,
    company_abn: company?.abn ?? null,
    company_registration_label: "ABN",
    company_registration: company?.abn ? `ABN ${company.abn}` : null,
    company_address: theme.address,
    company_phone: theme.phone,
    company_email: theme.email,
    company_website: theme.website,
    company_licence: theme.licenceNumber ? `${theme.licenceLabel || "Licence no."} ${theme.licenceNumber}` : null,
    company_logo: theme.logoDataUrl ? "logo" : null,
    today: { kind: "date", iso: new Date().toISOString() },
    generated_by_name: generatedBy,
  };
}

export interface RenderRequest<Data> {
  companyId: string;
  docType: string;
  /** A saved version, or content being edited (the editor's preview). */
  template: { versionId: string } | { content: TemplateContent };
  data: Data;
  format: "pdf" | "html";
  preview?: boolean;
  /** Drawn after the template's elements (the signing certificate). */
  after?: ReactNode;
  /** "after": only what's in `after` (a certificate going after other pages). */
  only?: "after";
  /** Turn off "Page x of y" (the pages get numbered after being joined to others). */
  pageNumbers?: false;
  generatedBy?: string | null;
  /**
   * Whose signature {signature} shows (docs/templates-block.md "Signatures"):
   * one kept on a sent document, or drawn now for a person. null: none.
   * Left out: the business's default design without a person's details.
   */
  signature?: FrozenSignature | { userId: string | null; designId?: string | null } | null;
}

export interface Rendered {
  html: string;
  /** For renderPdf. */
  pdf: { format: "A4" | "Letter"; landscape: boolean; marginsMm: [number, number, number, number]; footer: string; pageNumbers: boolean };
  title: string;
  /** Whether the template itself wants "Page x of y". */
  pageNumbers: boolean;
}

/** A document as HTML (and the PDF page settings it needs). */
export async function renderDocument<Data>(request: RenderRequest<Data>): Promise<Rendered> {
  const parts = (await typeParts(request.docType)) as unknown as DocumentTypeParts<Data>;
  let content: TemplateContent;
  if ("versionId" in request.template) {
    const version = await templateVersion(request.companyId, request.template.versionId);
    if (!version) throw notFound("That template version is missing");
    content = version.content;
  } else content = request.template.content;
  content = cleanContent(content, shapesFor(parts as DocumentTypeParts));
  const theme = await renderTheme(request.companyId, content, parts as DocumentTypeParts, { preview: request.preview });
  const signature = await signatureFor(request.companyId, request.signature);
  const values = { ...(await sharedValues(request.companyId, theme, request.generatedBy ?? null)), signature: signature?.html ? SIGNATURE_TOKEN : null, ...parts.values(request.data) };
  const title = parts.title(request.data);
  const drawn = await toHtml(
    TemplateDocument({
      content: request.only === "after" ? { ...content, body: [] } : content,
      elements: elementsFor(parts as DocumentTypeParts) as ElementDef<Data>[],
      theme,
      values,
      data: request.data,
      format: request.format,
      preview: request.preview,
      after: request.after,
      title: `${title} · ${theme.companyName}`,
      watermark: request.only === "after" ? null : (parts.watermark?.(request.data) ?? null),
    }),
  );
  const html = insertSignature(drawn, signature?.html ?? null);
  // The footer: the template's text, or the Branding footer, or the title.
  const footerText = fillText(content.footer.text || theme.footerText || title, { ...values, page: "{page}", pages: "{pages}" });
  const pdf = pdfPageFor(content, footerText);
  return { html, pdf: request.pageNumbers === false ? { ...pdf, pageNumbers: false } : pdf, title, pageNumbers: pdf.pageNumbers };
}

/** A kept signature as it is, or a person's drawn now (signatures.ts). */
async function signatureFor(companyId: string, wanted: RenderRequest<unknown>["signature"]): Promise<FrozenSignature | null> {
  // null: no signature (a document sent when there wasn't one).
  if (wanted === null) return null;
  if ("html" in (wanted ?? {})) return wanted as FrozenSignature;
  const { freezeSignature } = await import("./signatures");
  return freezeSignature(companyId, wanted ?? { userId: null }).catch((error) => {
    console.error("[templates] couldn't draw the signature", error);
    return null;
  });
}

export async function renderDocumentPdf<Data>(request: Omit<RenderRequest<Data>, "format">): Promise<Buffer> {
  const rendered = await renderDocument({ ...request, format: "pdf" });
  return renderPdf(rendered.html, rendered.pdf);
}

/** Notes that a sent or signed document was drawn with this version. */
export async function recordRendered(tx: Tx, input: { companyId: string; docType: string; recordId: string; templateVersionId: string | null; fileId: string | null; userId: string | null }) {
  await tx.renderedDocument.create({
    data: { companyId: input.companyId, docType: input.docType, recordId: input.recordId, templateVersionId: input.templateVersionId, fileId: input.fileId, renderedById: input.userId },
  });
}

// ---------------------------------------------------------------------
// The editor screen (Settings › Document templates)
// ---------------------------------------------------------------------

function requireType(ctx: RequestContext, docType: string) {
  const documentType = app().registry.documentType(docType);
  if (!documentType || !ctx.enabledBlocks.has(documentType.blockId)) throw notFound("There's no document type like that");
  return documentType;
}

async function ownTemplate(client: Client, companyId: string, id: string) {
  const template = await client.docTemplate.findFirst({ where: { id, companyId, deletedAt: null } });
  if (!template) throw notFound("That template isn't there any more");
  return template;
}

/** Every template, grouped by document type (or email type, for Settings › Email templates). */
export async function listTemplates(ctx: RequestContext, kind: TemplateKind = "document") {
  const companyId = requireCompany(ctx);
  const types = documentTypesFor(ctx, kind);
  for (const documentType of types) await ensureStarters(companyId, documentType.id, ctx.userId).catch((error) => console.error(`[templates] couldn't copy starters for ${documentType.id}`, error));
  const templates = await db.docTemplate.findMany({ where: { companyId, deletedAt: null, docType: { in: types.map((documentType) => documentType.id) } }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
  const versions = await db.docTemplateVersion.findMany({ where: { id: { in: templates.map((template) => template.currentVersionId ?? "") } }, select: { id: true, number: true, createdAt: true } });
  const versionById = new Map(versions.map((version) => [version.id, version]));
  return types.map((documentType) => ({
    ...documentType,
    templates: templates
      .filter((template) => template.docType === documentType.id)
      .map((template) => ({
        id: template.id,
        name: template.name,
        description: template.description,
        isDefault: template.isDefault,
        version: versionById.get(template.currentVersionId ?? "")?.number ?? 0,
        savedAt: versionById.get(template.currentVersionId ?? "")?.createdAt ?? template.createdAt,
        unsaved: !!template.draftContent,
      })),
  }));
}

/** Element and placeholder lists for the editor, without the drawing code. */
export async function editorKit(ctx: RequestContext, docType: string) {
  requireType(ctx, docType);
  const parts = await typeParts(docType);
  const elements: ElementMeta[] = elementsFor(parts).map(({ render: _render, container, ...element }) => ({ ...element, container: !!container }));
  const settings: FieldDef[] = parts.settings ? await parts.settings(ctx) : [];
  const recent = parts.recent && (!parts.permission || ctx.permissions.has(parts.permission)) ? await parts.recent(ctx).catch(() => []) : [];
  return {
    docType,
    name: parts.name,
    kind: parts.kind,
    elements,
    placeholders: [...sharedPlaceholdersFor(parts.kind), ...parts.placeholders],
    footerPlaceholders: FOOTER_PLACEHOLDERS,
    settings,
    starters: parts.starters.map((starter) => ({ key: starter.key, name: starter.name, description: starter.description })),
    recent,
  };
}

/** One template for the editor: its saved version and any unsaved changes. */
export async function getTemplate(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const template = await ownTemplate(db, companyId, id);
  requireType(ctx, template.docType);
  const versions = await db.docTemplateVersion.findMany({ where: { templateId: id }, orderBy: { number: "desc" }, select: { id: true, number: true, note: true, createdAt: true, createdById: true } });
  const current = template.currentVersionId ? await db.docTemplateVersion.findUnique({ where: { id: template.currentVersionId } }) : null;
  const names = new Map((await db.user.findMany({ where: { id: { in: versions.map((version) => version.createdById ?? "") } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]));
  return {
    id: template.id,
    docType: template.docType,
    name: template.name,
    description: template.description,
    isDefault: template.isDefault,
    saved: { content: (current?.content ?? defaultContent()) as unknown as TemplateContent, settings: (current?.settings ?? {}) as FieldValues, number: current?.number ?? 0 },
    draft: template.draftContent ? { content: template.draftContent as unknown as TemplateContent, settings: (template.draftSettings ?? current?.settings ?? {}) as FieldValues, updatedAt: template.draftUpdatedAt } : null,
    versions: versions.map((version) => ({ id: version.id, number: version.number, note: version.note, createdAt: version.createdAt, by: names.get(version.createdById ?? "") ?? null })),
  };
}

async function cleanInput(ctx: RequestContext, docType: string, content: unknown, settings: unknown) {
  const parts = await typeParts(docType);
  const shapes = shapesFor(parts);
  const cleanedContent = cleanContent(content, shapes);
  const settingsFields = parts.settings ? await parts.settings(ctx) : [];
  const cleanedSettings = cleanFields(settingsFields, settings);
  // Placeholder names that don't exist, so the editor can list them (an email's subject too).
  const known = [...sharedPlaceholdersFor(parts.kind), ...parts.placeholders, ...FOOTER_PLACEHOLDERS].map((placeholder) => placeholder.name);
  const settingTexts = settingsFields.flatMap((field) => (field.kind === "text" && typeof cleanedSettings[field.key] === "string" ? [cleanedSettings[field.key] as string] : []));
  const warnings = [...new Set([...textsIn(cleanedContent, shapes), ...settingTexts].flatMap((text) => unknownPlaceholders(text, known)))];
  return { content: cleanedContent, settings: cleanedSettings, warnings, parts };
}

/** Pictures the template uses must be this business's; new uploads are attached to templates. */
async function attachImages(tx: Tx, ctx: RequestContext, content: TemplateContent, parts: DocumentTypeParts) {
  const companyId = requireCompany(ctx);
  for (const fileId of imageIds(content, parts)) {
    const file = await tx.storedFile.findUnique({ where: { id: fileId } });
    if (file?.companyId === companyId && file.blockId) continue;
    try {
      await attachFile(tx, fileId, { companyId, userId: ctx.userId, blockId: MOD });
    } catch {
      throw badRequest("A picture in this template can't be used. Upload it again.");
    }
  }
}

/** Keeps unsaved changes (the editor sends them as you work). */
export async function saveDraft(ctx: RequestContext, id: string, input: { content: unknown; settings?: unknown }) {
  const companyId = requireCompany(ctx);
  const template = await ownTemplate(db, companyId, id);
  requireType(ctx, template.docType);
  const { content, settings, warnings, parts } = await cleanInput(ctx, template.docType, input.content, input.settings);
  await db.$transaction(async (tx) => {
    await attachImages(tx, ctx, content, parts);
    await tx.docTemplate.update({
      where: { id },
      data: { draftContent: content as unknown as Prisma.InputJsonValue, draftSettings: settings as Prisma.InputJsonValue, draftUpdatedAt: new Date(), draftUpdatedById: ctx.userId },
    });
  });
  return { content, settings, warnings };
}

async function addVersion(tx: Tx, ctx: RequestContext, templateId: string, content: TemplateContent, settings: FieldValues, note: string | null) {
  const last = await tx.docTemplateVersion.findFirst({ where: { templateId }, orderBy: { number: "desc" }, select: { number: true } });
  const version = await tx.docTemplateVersion.create({
    data: { templateId, number: (last?.number ?? 0) + 1, content: content as unknown as Prisma.InputJsonValue, settings: settings as Prisma.InputJsonValue, note, createdById: ctx.userId },
  });
  await tx.docTemplate.update({ where: { id: templateId }, data: { currentVersionId: version.id, draftContent: DbNull, draftSettings: DbNull, draftUpdatedAt: null, draftUpdatedById: null } });
  return version;
}

/** Save: the changes become the next version. Documents already sent keep theirs. */
export async function saveVersion(ctx: RequestContext, id: string, input: { content: unknown; settings?: unknown; note?: string | null }) {
  const companyId = requireCompany(ctx);
  const template = await ownTemplate(db, companyId, id);
  requireType(ctx, template.docType);
  const { content, settings, warnings, parts } = await cleanInput(ctx, template.docType, input.content, input.settings);
  const version = await db.$transaction(async (tx) => {
    await attachImages(tx, ctx, content, parts);
    const version = await addVersion(tx, ctx, id, content, settings, input.note?.trim() || null);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "DocTemplate", entityId: id, action: "saved", diff: { name: template.name, version: version.number } });
    return version;
  });
  return { number: version.number, warnings, template: await getTemplate(ctx, id) };
}

export async function discardDraft(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await ownTemplate(db, companyId, id);
  await db.docTemplate.update({ where: { id }, data: { draftContent: DbNull, draftSettings: DbNull, draftUpdatedAt: null, draftUpdatedById: null } });
  return getTemplate(ctx, id);
}

/** One saved version's content (History › Look). */
export async function versionContent(ctx: RequestContext, id: string, versionId: string) {
  const companyId = requireCompany(ctx);
  await ownTemplate(db, companyId, id);
  const version = await db.docTemplateVersion.findFirst({ where: { id: versionId, templateId: id } });
  if (!version) throw notFound("That version isn't on this template");
  return { number: version.number, content: version.content as unknown as TemplateContent, settings: (version.settings ?? {}) as FieldValues };
}

/** An older version saved again as the newest. */
export async function restoreVersion(ctx: RequestContext, id: string, versionId: string) {
  const companyId = requireCompany(ctx);
  const template = await ownTemplate(db, companyId, id);
  const version = await db.docTemplateVersion.findFirst({ where: { id: versionId, templateId: id } });
  if (!version) throw notFound("That version isn't on this template");
  const { content, settings } = await cleanInput(ctx, template.docType, version.content, version.settings);
  await db.$transaction(async (tx) => {
    const added = await addVersion(tx, ctx, id, content, settings, `Restored version ${version.number}`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "DocTemplate", entityId: id, action: "restored", diff: { name: template.name, from: version.number, version: added.number } });
  });
  return getTemplate(ctx, id);
}

/** A new template: from a starter, a copy of another, or blank. */
export async function createTemplate(ctx: RequestContext, input: { docType: string; name: string; starterKey?: string | null; copyOf?: string | null }) {
  const companyId = requireCompany(ctx);
  requireType(ctx, input.docType);
  const parts = await typeParts(input.docType);
  let content: unknown = parts.kind === "email" || parts.kind === "signature" ? emailContent([]) : defaultContent();
  let settings: unknown = {};
  if (input.copyOf) {
    const source = await ownTemplate(db, companyId, input.copyOf);
    if (source.docType !== input.docType) throw badRequest("That template is for a different document");
    const version = source.currentVersionId ? await db.docTemplateVersion.findUnique({ where: { id: source.currentVersionId } }) : null;
    content = source.draftContent ?? version?.content ?? content;
    settings = source.draftSettings ?? version?.settings ?? {};
  } else if (input.starterKey) {
    const starter = parts.starters.find((candidate) => candidate.key === input.starterKey);
    if (!starter) throw badRequest("There's no starter like that");
    content = starter.content;
    settings = starter.settings ?? {};
  }
  const cleaned = await cleanInput(ctx, input.docType, content, settings);
  const template = await db.$transaction(async (tx) => {
    const template = await tx.docTemplate.create({ data: { companyId, docType: input.docType, name: input.name, createdById: ctx.userId } });
    await attachImages(tx, ctx, cleaned.content, parts);
    await addVersion(tx, ctx, template.id, cleaned.content, cleaned.settings, input.copyOf ? "Copied" : input.starterKey ? "Starter" : "Blank");
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "DocTemplate", entityId: template.id, action: "created", diff: { name: input.name, docType: input.docType } });
    return template;
  });
  return { id: template.id };
}

export async function updateTemplateDetails(ctx: RequestContext, id: string, input: { name?: string; description?: string | null; isDefault?: boolean }) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const template = await ownTemplate(tx, companyId, id);
    if (input.isDefault === false && template.isDefault) throw conflict("Pick another template as the default instead");
    if (input.isDefault) await tx.docTemplate.updateMany({ where: { companyId, docType: template.docType, isDefault: true }, data: { isDefault: false } });
    await tx.docTemplate.update({ where: { id }, data: { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.description !== undefined ? { description: input.description } : {}), ...(input.isDefault ? { isDefault: true } : {}) } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "DocTemplate", entityId: id, action: input.isDefault ? "made_default" : "renamed", diff: { name: input.name ?? template.name } });
  });
  return getTemplate(ctx, id);
}

/** Deleted templates are hidden; documents sent with them keep their version. */
export async function deleteTemplate(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const template = await ownTemplate(tx, companyId, id);
    if (template.isDefault) throw conflict("This is the default. Make another template the default first.");
    // A signature design: not everyone's Default, and whoever used it goes back to their own Default.
    if (template.docType === SIGNATURE_DOC_TYPE) {
      if (await tx.signatureAssignment.count({ where: { companyId, templateId: id, target: "everyone", use: "default" } })) throw conflict("This is everyone's Default signature. Make another design everyone's Default first.");
      await (await import("./signatures")).dropDesignAssignments(tx, companyId, id);
    }
    await tx.docTemplate.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "DocTemplate", entityId: id, action: "deleted", diff: { name: template.name } });
  });
  return { ok: true };
}

/**
 * The editor's live preview: the content being edited, drawn with sample
 * data or a real record (checked with the document type's permission).
 */
export async function previewTemplate(ctx: RequestContext, input: { docType: string; content: unknown; settings?: unknown; recordId?: string | null; format: "html" | "pdf" }) {
  const companyId = requireCompany(ctx);
  requireType(ctx, input.docType);
  const parts = await typeParts(input.docType);
  // Emails: the email as the client would see it, with its subject (emails.ts).
  if (parts.kind === "email") {
    if (input.format === "pdf") throw badRequest("Emails don't have a PDF. Send a test email instead.");
    const { previewEmail } = await import("./emails");
    return previewEmail(ctx, { docType: input.docType, content: input.content, settings: input.settings });
  }
  // Signature designs: drawn for the member picked in Preview as, else with sample details (signatures.ts).
  if (parts.kind === "signature") {
    if (input.format === "pdf") throw badRequest("Signatures don't have a PDF of their own. Send a test email instead.");
    const { previewSignature } = await import("./signatures");
    return previewSignature(ctx, { content: input.content, memberId: input.recordId ?? null });
  }
  let data: unknown;
  if (input.recordId) {
    if (!parts.load) throw badRequest("This document can't be previewed with a real one yet");
    if (parts.permission && !ctx.permissions.has(parts.permission)) throw forbidden();
    data = await parts.load(ctx, input.recordId);
  } else data = parts.sample();
  const content = cleanContent(input.content, shapesFor(parts));
  const user = await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
  // {signature} shows the signature of whoever is looking.
  const rendered = await renderDocument({ companyId, docType: input.docType, template: { content }, data, format: input.format, preview: input.format === "html", generatedBy: user?.name ?? null, signature: { userId: ctx.userId } });
  if (input.format === "html") return { html: rendered.html };
  return renderPdf(rendered.html, rendered.pdf);
}

/** Pictures used by templates: anyone in the business may see them (the editor shows them). */
export async function canReadTemplatePicture(ctx: RequestContext, fileId: string): Promise<boolean> {
  if (!ctx.companyId) return false;
  const file = await db.storedFile.findUnique({ where: { id: fileId }, select: { companyId: true, blockId: true } });
  return file?.companyId === ctx.companyId && file.blockId === MOD;
}

// ---------------------------------------------------------------------
// PDF preview inside Grid: the PDF's pages as pictures (never a new tab)
// ---------------------------------------------------------------------

const PREVIEWS_KEPT = 6;
const previewFolder = (companyId: string, key?: string) => (key ? cacheRoot("templates", "preview", companyId, key) : cacheRoot("templates", "preview", companyId));

/** The PDF of what's being edited, as page pictures for PageViewer. */
export async function previewPages(ctx: RequestContext, input: { docType: string; content: unknown; recordId?: string | null }) {
  const companyId = requireCompany(ctx);
  const pdf = (await previewTemplate(ctx, { ...input, format: "pdf" })) as Buffer;
  const { quotes: level } = await getRenderingSettings();
  const key = createHash("sha256").update(pdf).update(level).digest("hex").slice(0, 24);
  const folder = previewFolder(companyId, key);
  let sizes = await readFile(path.join(folder, "sizes.json"), "utf8").then((text) => JSON.parse(text) as [number, number][]).catch(() => null);
  if (!sizes) {
    const work = await mkdtemp(path.join(tmpdir(), "grid-template-pdf-"));
    try {
      const file = path.join(work, "preview.pdf");
      await writeFile(file, pdf);
      sizes = await renderPdfPages(file, folder, { dpi: pageDpi(level, await pdfLongestSideInches(file)), timeoutMs: 2 * 60_000 });
      await writeFile(path.join(folder, "sizes.json"), JSON.stringify(sizes));
    } finally {
      await rm(work, { recursive: true, force: true });
    }
    // Only the newest few previews per business are kept.
    const others = await readdir(previewFolder(companyId), { withFileTypes: true }).catch(() => []);
    const dated = await Promise.all(
      others.filter((entry) => entry.isDirectory() && entry.name !== key).map(async (entry) => ({ name: entry.name, at: (await stat(previewFolder(companyId, entry.name)).catch(() => null))?.mtimeMs ?? 0 })),
    );
    for (const old of dated.sort((first, second) => second.at - first.at).slice(PREVIEWS_KEPT - 1)) await rm(previewFolder(companyId, old.name), { recursive: true, force: true });
  }
  return { key, pages: sizes };
}

/** One preview page picture ("p2.jpg"). */
export async function previewPageResponse(ctx: RequestContext, key: string, name: string) {
  if (!/^[0-9a-f]{24}$/.test(key) || !/^p\d{1,4}\.jpg$/.test(name)) throw notFound();
  const full = path.join(previewFolder(requireCompany(ctx), key), name);
  try {
    const stats = await stat(/*turbopackIgnore: true*/ full);
    return new Response(Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ full)) as ReadableStream, {
      headers: { "content-type": "image/jpeg", "content-length": String(stats.size), "cache-control": "private, max-age=31536000, immutable" },
    });
  } catch {
    throw notFound();
  }
}
