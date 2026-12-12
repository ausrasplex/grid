// Signatures (docs/templates-block.md "Signatures"): a business's signature
// designs, who uses which, each person's details, and drawing a person's
// signature for `{signature}` in documents and emails.
//
// A design is a template of the document type `templates.signature`, made
// in the same editor as email templates, with Person placeholders
// ({person_name}, {person_job_title}…) filled in for whoever it's from. So
// one design does the whole team.

import "server-only";
import type { ReactElement, ReactNode } from "react";
import juice from "juice";
import { app, badRequest, conflict, forbidden, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, type Tx } from "@grid/db";
import { cleanContent, newElement, richFromText, type ElementShape } from "./content";
import { elementsFor, ensureStarters, renderTheme, shapesFor, sharedValues, typeParts } from "./documents";
import { EmailDocument, EmailNodes } from "./email-renderer";
import { emailContent } from "./email-types";
import { embedPictures, singleQuotesInStyles, textFromHtml } from "./email-rules";
import { fontStack } from "./fonts-rules";
import { FONT_SIZE_PX, paletteFor } from "./renderer";
import {
  PERSON_PLACEHOLDERS,
  SIGNATURE_DOC_TYPE,
  designToUse,
  designsFor,
  personValues,
  pngFromDataUrl,
  pngSize,
  type AssignmentRow,
  type AssignmentTarget,
  type AssignmentUse,
  type FrozenSignature,
  type PersonDetails,
  type PersonPlace,
} from "./signature-rules";
import type { SignatureData } from "./elements/signature";
import type { DocumentTypeParts, ElementNode, FieldValues, PlaceholderValues, TemplateContent } from "./types";

const MOD = "templates";

// ---------------------------------------------------------------------
// The document type: templates.signature
// ---------------------------------------------------------------------

/** What a design is drawn with: the person's placeholder values and their drawn signature. */
export interface SignatureDesignData extends SignatureData {
  values: PlaceholderValues;
}

const shape = (type: string): ElementShape => ({ type, fields: [], styleGroups: [] });
const node = (type: string, options: FieldValues = {}, style: FieldValues = {}): ElementNode => ({ ...newElement(shape(type)), options, style });

const drawn = (height = 56) => node("signature.drawn", { height }, { spaceBelow: 4 });
const nameLine = () => node("heading", { text: "{person_name}", level: "3" }, { spaceBelow: 2 });
const lines = (text: string) => node("email.details", { lines: text, title: "", highlight: false }, { spaceBelow: 10, fontSize: "sm" });

/** The starters every business gets. The first is everyone's Default until the Owner changes it. */
const STARTERS = [
  {
    key: "standard",
    name: "Standard",
    // The emails' own Business details element covers the business, so it isn't repeated here.
    description: "Drawn signature, name, job title, mobile and email, and your logo",
    body: [drawn(), nameLine(), lines("{person_job_title}\nMobile: {person_mobile}\nEmail: {person_email}"), node("image", { image: "logo", height: 40, alt: "" }, { spaceAbove: 4, spaceBelow: 0 })],
  },
  {
    key: "short",
    name: "Short",
    description: "Name and mobile only, for quick replies",
    body: [node("text", { content: richFromText("{person_name} · {company_name}\n{person_mobile}") }, { spaceBelow: 0 })],
  },
];

/** Sample details for the editor's preview when nobody is picked in Preview as. */
const sampleValues = (): PlaceholderValues => Object.fromEntries(PERSON_PLACEHOLDERS.map((placeholder) => [placeholder.name, placeholder.sample || null]));

export const signatureType: DocumentTypeParts<SignatureDesignData> = {
  placeholders: PERSON_PLACEHOLDERS,
  elements: [],
  starters: STARTERS.map((starter) => ({ key: starter.key, name: starter.name, description: starter.description, content: emailContent(starter.body) })),
  sample: () => ({ values: sampleValues(), drawn: null }),
  values: (data) => data.values,
  // Preview as: the business's members.
  recent: async (ctx) => (await activeMembers(requireCompany(ctx))).map((member) => ({ id: member.userId, label: member.name })),
  load: async (ctx, memberId) => designDataFor(requireCompany(ctx), memberId, { drawnFor: ctx.userId }),
  title: () => "Signature",
};

// ---------------------------------------------------------------------
// People in the business
// ---------------------------------------------------------------------

interface Member {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  roleId: string;
  roleName: string;
}

async function activeMembers(companyId: string): Promise<Member[]> {
  const memberships = await db.membership.findMany({
    where: { companyId, status: "ACTIVE", user: { deletedAt: null } },
    include: { user: { select: { id: true, name: true, email: true, phone: true } }, role: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return memberships.map((membership) => ({
    userId: membership.user.id,
    name: membership.user.name,
    email: membership.user.email,
    phone: membership.user.phone,
    roleId: membership.role.id,
    roleName: membership.role.name,
  }));
}

async function memberOf(companyId: string, userId: string): Promise<Member | null> {
  return (await activeMembers(companyId)).find((member) => member.userId === userId) ?? null;
}

/** Where a person sits for assignments (their role; departments when they arrive). */
const placeOf = (member: Member | null, userId: string): PersonPlace => ({ userId, roleId: member?.roleId ?? null, departmentIds: [] });

async function detailsOf(companyId: string, member: Member): Promise<PersonDetails> {
  const own = await db.signaturePerson.findUnique({ where: { companyId_userId: { companyId, userId: member.userId } } });
  return { name: member.name, email: member.email, jobTitle: own?.jobTitle ?? null, role: member.roleName, departments: [], mobile: own?.mobile?.trim() || member.phone };
}

async function drawnDataUrl(userId: string): Promise<string | null> {
  const row = await db.drawnSignature.findUnique({ where: { userId } });
  return row ? `data:image/png;base64,${Buffer.from(row.png).toString("base64")}` : null;
}

/**
 * A member's details for drawing a design. Their drawn signature only goes
 * in for themselves (`drawnFor` is who's looking): an Owner previewing
 * someone else sees where it would go, never the signature itself.
 */
async function designDataFor(companyId: string, memberId: string, options: { drawnFor: string | null }): Promise<SignatureDesignData> {
  const member = await memberOf(companyId, memberId);
  if (!member) throw notFound("They aren't in this business");
  const showDrawn = options.drawnFor === null || options.drawnFor === memberId;
  return { values: personValues(await detailsOf(companyId, member)), drawn: showDrawn ? await drawnDataUrl(memberId) : null };
}

// ---------------------------------------------------------------------
// Designs and who uses them
// ---------------------------------------------------------------------

/**
 * The starters, copied once; the first time, Standard becomes everyone's
 * Default so `{signature}` works straight away.
 */
export async function ensureSignatureSetup(companyId: string, userId: string | null = null): Promise<void> {
  const before = await db.docTemplate.count({ where: { companyId, docType: SIGNATURE_DOC_TYPE } });
  await ensureStarters(companyId, SIGNATURE_DOC_TYPE, userId);
  if (before) return;
  const standard = await db.docTemplate.findFirst({ where: { companyId, docType: SIGNATURE_DOC_TYPE, starterKey: "standard", deletedAt: null } });
  if (standard && !(await db.signatureAssignment.count({ where: { companyId } }))) {
    await db.signatureAssignment.create({ data: { companyId, templateId: standard.id, target: "everyone", targetId: "", use: "default", createdById: userId } }).catch(() => undefined);
  }
}

async function liveDesignIds(companyId: string): Promise<Set<string>> {
  const designs = await db.docTemplate.findMany({ where: { companyId, docType: SIGNATURE_DOC_TYPE, deletedAt: null, currentVersionId: { not: null } }, select: { id: true } });
  return new Set(designs.map((design) => design.id));
}

async function assignmentRows(companyId: string): Promise<AssignmentRow[]> {
  return db.signatureAssignment.findMany({ where: { companyId }, select: { templateId: true, target: true, targetId: true, use: true } });
}

/** The designs a person may use and their Default (no person: the business's own Default for everyone). */
async function designsOf(companyId: string, userId: string | null) {
  await ensureSignatureSetup(companyId);
  const [rows, existing, settings] = await Promise.all([assignmentRows(companyId), liveDesignIds(companyId), db.signatureSettings.findUnique({ where: { companyId } })]);
  if (!userId) return { designs: designsFor(rows.filter((row) => row.target === "everyone"), placeOf(null, ""), [], existing), member: null };
  const member = await memberOf(companyId, userId);
  // Someone not (or no longer) in the business gets the business's own.
  if (!member) return { designs: designsFor(rows.filter((row) => row.target === "everyone"), placeOf(null, userId), [], existing), member: null };
  return { designs: designsFor(rows, placeOf(member, userId), settings?.departmentOrder ?? [], existing), member };
}

// ---------------------------------------------------------------------
// Drawing a signature
// ---------------------------------------------------------------------

/**
 * Rules for a signature inside any page (a PDF's or an email's), so it looks
 * the same everywhere: a PDF's own table borders and padding don't reach it
 * (each element's own spacing is inline, so it still wins).
 */
function fragmentCss(content: TemplateContent, palette: ReturnType<typeof paletteFor>): string {
  const font = fontStack(content.defaults.fontFamily, palette.fontCategories);
  const size = FONT_SIZE_PX[content.defaults.fontSize] ?? 14;
  return `
  .grid-signature { font-family: ${font}; font-size: ${size}px; line-height: 1.5; color: ${palette.text}; }
  .grid-signature table { width: 100%; border-collapse: collapse; margin: 0; }
  .grid-signature td, .grid-signature th { border: 0; padding: 0; background: transparent; vertical-align: top; }
  .grid-signature td { font-family: ${font}; }
  .grid-signature p { margin: 0 0 6px; }
  .grid-signature p:last-child { margin-bottom: 0; }
  .grid-signature h1, .grid-signature h2, .grid-signature h3 { margin: 0 0 4px; line-height: 1.25; }
  .grid-signature a { color: ${palette.accent}; }
  .grid-signature .muted { color: ${palette.muted}; }
  .grid-signature .small { font-size: 12px; line-height: 1.5; }
  `;
}

async function staticMarkup(element: ReactNode): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(element as ReactElement);
}

/** A design drawn for a person, as HTML to go inside a document or email. Empty when nothing in it has anything to show. */
async function drawFragment(companyId: string, rawContent: unknown, data: SignatureDesignData): Promise<string> {
  const parts = await typeParts(SIGNATURE_DOC_TYPE);
  const content = cleanContent(rawContent, shapesFor(parts));
  const theme = await renderTheme(companyId, content, parts, { email: true });
  const values = { ...(await sharedValues(companyId, theme, null)), ...data.values };
  const palette = paletteFor(content, theme);
  const nodes = await staticMarkup(
    <EmailNodes nodes={content.body} palette={palette} input={{ content, elements: elementsFor(parts), theme, values, data, preview: false, subject: "", preheader: "" }} />,
  );
  if (!nodes.trim()) return "";
  return `<div class="grid-signature"><style>${fragmentCss(content, palette)}</style>${nodes}</div>`;
}

/**
 * A person's signature, drawn now: the design picked for this email (if
 * they're allowed it), else the one they chose, else their Default. No
 * person: the business's Default with the person's details left out. Null
 * when there's no design for them. Kept as it is on sent documents.
 */
export async function freezeSignature(companyId: string, wanted: { userId: string | null; designId?: string | null }): Promise<FrozenSignature | null> {
  const { designs, member } = await designsOf(companyId, wanted.userId);
  const chosen = member ? (await db.signaturePerson.findUnique({ where: { companyId_userId: { companyId, userId: member.userId } } }))?.chosenTemplateId : null;
  const designId = designToUse(designs, { picked: wanted.designId, chosen });
  if (!designId) return null;
  const design = await db.docTemplate.findFirst({ where: { id: designId, companyId, deletedAt: null } });
  if (!design?.currentVersionId) return null;
  const version = await db.docTemplateVersion.findUniqueOrThrow({ where: { id: design.currentVersionId } });
  const data: SignatureDesignData = member ? { values: personValues(await detailsOf(companyId, member)), drawn: await drawnDataUrl(member.userId) } : { values: personValues(null), drawn: null };
  const html = await drawFragment(companyId, version.content, data);
  if (!html) return null;
  return { html, text: textFromHtml(html).trim(), versionId: version.id, userId: member?.userId ?? null };
}

/** The editor's preview: the design in a white card, for a member picked in Preview as, else with sample details. */
export async function previewSignature(ctx: RequestContext, input: { content: unknown; memberId: string | null }) {
  const companyId = requireCompany(ctx);
  const parts = await typeParts(SIGNATURE_DOC_TYPE);
  const content = cleanContent(input.content, shapesFor(parts));
  const data = input.memberId ? await designDataFor(companyId, input.memberId, { drawnFor: ctx.userId }) : signatureType.sample();
  const theme = await renderTheme(companyId, content, parts, { preview: true, email: true });
  const values = { ...(await sharedValues(companyId, theme, null)), ...data.values };
  const { toHtml } = await import("./render");
  const html = await toHtml(EmailDocument({ content, elements: elementsFor(parts), theme, values, data, preview: true, subject: "Signature", preheader: "" }));
  return { html };
}

/** Send test (the signature editor): an email to me with the design as it is in the editor, filled in with my details. */
export async function sendSignatureTest(ctx: RequestContext, input: { content: unknown }) {
  const companyId = requireCompany(ctx);
  const user = await db.user.findUnique({ where: { id: ctx.userId }, select: { email: true } });
  if (!user?.email) throw badRequest("Your account has no email address to send it to");
  if (!(await app().mail.configured({ companyId }))) throw badRequest("Email isn't set up yet (Settings › Domain & mail server, or the server's Settings › Email).");
  const member = await memberOf(companyId, ctx.userId);
  const data: SignatureDesignData = member ? { values: personValues(await detailsOf(companyId, member)), drawn: await drawnDataUrl(ctx.userId) } : signatureType.sample();
  const fragment = await drawFragment(companyId, input.content, data);
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#ffffff"><p style="font-family:Arial,sans-serif;font-size:14px;color:#6b7280;margin:0 0 18px">This is how your signature looks in emails:</p>${fragment || "<p>(Nothing to show: every line in this design is empty for you.)</p>"}</body></html>`;
  const { html: embedded, pictures } = embedPictures(juice(singleQuotesInStyles(html), { removeStyleTags: true, preserveMediaQueries: true }));
  await app().mail.send({ to: user.email, subject: "Test: your signature", text: textFromHtml(html), html: embedded, attachments: pictures }, { companyId });
  return { sentTo: user.email };
}

// ---------------------------------------------------------------------
// Settings › Emails › Signatures
// ---------------------------------------------------------------------

/** Everything the Signatures page shows: designs and who uses them, roles, members and their details. */
export async function signaturesOverview(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  await ensureSignatureSetup(companyId, ctx.userId);
  const [designs, rows, roles, members, people, settings] = await Promise.all([
    db.docTemplate.findMany({ where: { companyId, docType: SIGNATURE_DOC_TYPE, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, description: true, draftContent: true, currentVersionId: true } }),
    db.signatureAssignment.findMany({ where: { companyId }, select: { id: true, templateId: true, target: true, targetId: true, use: true } }),
    db.role.findMany({ where: { companyId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, systemRole: true } }),
    activeMembers(companyId),
    db.signaturePerson.findMany({ where: { companyId } }),
    db.signatureSettings.findUnique({ where: { companyId } }),
  ]);
  const drawnBy = new Set((await db.drawnSignature.findMany({ where: { userId: { in: members.map((member) => member.userId) } }, select: { userId: true } })).map((row) => row.userId));
  const personBy = new Map(people.map((person) => [person.userId, person]));
  const existing = new Set(designs.map((design) => design.id));
  return {
    designs: designs.map((design) => ({ id: design.id, name: design.name, description: design.description, unsaved: !!design.draftContent, assignments: rows.filter((row) => row.templateId === design.id) })),
    // Admins see their role; it's on the list like the others.
    roles: roles.map((role) => ({ id: role.id, name: role.name })),
    members: members.map((member) => {
      const own = personBy.get(member.userId);
      const designsForMember = designsFor(rows, placeOf(member, member.userId), settings?.departmentOrder ?? [], existing);
      return {
        userId: member.userId,
        name: member.name,
        email: member.email,
        role: member.roleName,
        roleId: member.roleId,
        jobTitle: own?.jobTitle ?? "",
        mobile: own?.mobile ?? "",
        profilePhone: member.phone ?? "",
        hasDrawn: drawnBy.has(member.userId),
        uses: designToUse(designsForMember, { chosen: own?.chosenTemplateId }),
        allowed: designsForMember.allowed,
      };
    }),
    settings: { membersEditDetails: settings?.membersEditDetails ?? false },
  };
}

async function ownDesign(tx: Tx, companyId: string, templateId: string) {
  const design = await tx.docTemplate.findFirst({ where: { id: templateId, companyId, docType: SIGNATURE_DOC_TYPE, deletedAt: null } });
  if (!design) throw notFound("That signature design isn't there any more");
  return design;
}

async function checkTarget(tx: Tx, companyId: string, target: AssignmentTarget, targetId: string) {
  if (target === "everyone") return "";
  if (target === "role") {
    if (!(await tx.role.count({ where: { id: targetId, companyId } }))) throw badRequest("That role isn't in this business");
    return targetId;
  }
  if (target === "member") {
    if (!(await tx.membership.count({ where: { companyId, userId: targetId, status: { in: ["ACTIVE", "INVITED"] } } }))) throw badRequest("They aren't in this business");
    return targetId;
  }
  throw badRequest("Departments aren't in Grid yet");
}

/**
 * Who uses a design: the whole list for it at once (Everyone, roles,
 * members), each Default or Allowed. A Default here takes over from any
 * other design's Default for the same people (one Default per target);
 * that design stays Allowed for them.
 */
export async function setAssignments(ctx: RequestContext, templateId: string, input: { target: AssignmentTarget; targetId: string; use: AssignmentUse }[]) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const design = await ownDesign(tx, companyId, templateId);
    const cleaned: { target: AssignmentTarget; targetId: string; use: AssignmentUse }[] = [];
    for (const row of input) {
      const targetId = await checkTarget(tx, companyId, row.target, row.targetId);
      if (!cleaned.some((existing) => existing.target === row.target && existing.targetId === targetId)) cleaned.push({ target: row.target, targetId, use: row.use });
    }
    await tx.signatureAssignment.deleteMany({ where: { companyId, templateId } });
    for (const row of cleaned) {
      if (row.use === "default") await tx.signatureAssignment.updateMany({ where: { companyId, target: row.target, targetId: row.targetId, use: "default" }, data: { use: "allowed" } });
      await tx.signatureAssignment.create({ data: { companyId, templateId, target: row.target, targetId: row.targetId, use: row.use, createdById: ctx.userId } });
    }
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "SignatureDesign", entityId: templateId, action: "assigned", diff: { name: design.name, uses: cleaned.map((row) => `${row.target}${row.targetId ? `:${row.targetId}` : ""} ${row.use}`) } });
  });
  return signaturesOverview(ctx);
}

/** A design is about to be deleted: whoever used it goes back to their other Defaults. */
export async function dropDesignAssignments(tx: Tx, companyId: string, templateId: string) {
  await tx.signatureAssignment.deleteMany({ where: { companyId, templateId } });
  await tx.signaturePerson.updateMany({ where: { companyId, chosenTemplateId: templateId }, data: { chosenTemplateId: null } });
}

/** A member's job title and mobile on signatures (the Owner's, or their own when the business allows it). */
export async function setPersonDetails(ctx: RequestContext, userId: string, input: { jobTitle?: string | null; mobile?: string | null }) {
  const companyId = requireCompany(ctx);
  const isManager = ctx.permissions.has("templates.manage");
  if (!isManager) {
    const settings = await db.signatureSettings.findUnique({ where: { companyId } });
    if (userId !== ctx.userId || !settings?.membersEditDetails) throw forbidden("Only the Owner can change these");
  }
  if (!(await memberOf(companyId, userId))) throw notFound("They aren't in this business");
  const data = {
    ...(input.jobTitle !== undefined ? { jobTitle: input.jobTitle?.trim() || null } : {}),
    ...(input.mobile !== undefined ? { mobile: input.mobile?.trim() || null } : {}),
  };
  await db.$transaction(async (tx) => {
    await tx.signaturePerson.upsert({ where: { companyId_userId: { companyId, userId } }, create: { companyId, userId, ...data }, update: data });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "SignatureDetails", entityId: userId, action: "updated", diff: data });
  });
  return { ok: true };
}

export async function setSignatureSettings(ctx: RequestContext, input: { membersEditDetails: boolean }) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    await tx.signatureSettings.upsert({ where: { companyId }, create: { companyId, membersEditDetails: input.membersEditDetails }, update: { membersEditDetails: input.membersEditDetails } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "SignatureSettings", entityId: companyId, action: "updated", diff: input });
  });
  return { ok: true };
}

// ---------------------------------------------------------------------
// Profile › My signature, and the Send screen's picker
// ---------------------------------------------------------------------

/**
 * What I can pick: the designs I'm allowed, each drawn for me, the one I
 * use now and my Default. `emailType` (the Send screen): whether that
 * email's template already shows a signature.
 */
export async function mySignature(ctx: RequestContext, options: { emailType?: string | null; drawPreviews?: boolean } = {}) {
  const companyId = requireCompany(ctx);
  const { designs, member } = await designsOf(companyId, ctx.userId);
  const own = await db.signaturePerson.findUnique({ where: { companyId_userId: { companyId, userId: ctx.userId } } });
  const settings = await db.signatureSettings.findUnique({ where: { companyId } });
  const rows = await db.docTemplate.findMany({ where: { id: { in: designs.allowed }, companyId }, select: { id: true, name: true, description: true, currentVersionId: true } });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const data: SignatureDesignData | null = member ? { values: personValues(await detailsOf(companyId, member)), drawn: await drawnDataUrl(ctx.userId) } : null;
  const choices = [];
  for (const id of designs.allowed) {
    const row = byId.get(id);
    if (!row?.currentVersionId) continue;
    let preview: string | null = null;
    if (options.drawPreviews && data) {
      const version = await db.docTemplateVersion.findUnique({ where: { id: row.currentVersionId } });
      preview = version ? await drawFragment(companyId, version.content, data) : null;
    }
    choices.push({ id, name: row.name, description: row.description, isDefault: id === designs.defaultId, preview });
  }
  return {
    designs: choices,
    uses: designToUse(designs, { chosen: own?.chosenTemplateId }),
    defaultId: designs.defaultId,
    details: { jobTitle: own?.jobTitle ?? "", mobile: own?.mobile ?? "", profilePhone: member?.phone ?? "", canEdit: ctx.permissions.has("templates.manage") || !!settings?.membersEditDetails },
    hasDrawn: !!(await db.drawnSignature.count({ where: { userId: ctx.userId } })),
    templateShowsSignature: options.emailType ? await templateShowsSignature(companyId, options.emailType) : false,
  };
}

/** Whether the business's template for an email already has a signature ({signature} or the Signature element). */
async function templateShowsSignature(companyId: string, emailType: string): Promise<boolean> {
  const definition = app().registry.documentType(emailType);
  if (!definition || definition.kind !== "email") return false;
  const { chooseTemplate } = await import("./documents");
  const template = await chooseTemplate(companyId, emailType).catch(() => null);
  return !!template && /"type":"signature"|\{signature[|}]/.test(JSON.stringify(template.content));
}

/** Profile › My signature: the design I use from now on (one I'm allowed), or back to my Default. */
export async function chooseMyDesign(ctx: RequestContext, templateId: string | null) {
  const companyId = requireCompany(ctx);
  const { designs } = await designsOf(companyId, ctx.userId);
  if (templateId && !designs.allowed.includes(templateId)) throw conflict("You can't use that signature. Ask the Owner.");
  const chosen = templateId && templateId !== designs.defaultId ? templateId : null;
  await db.$transaction(async (tx) => {
    await tx.signaturePerson.upsert({ where: { companyId_userId: { companyId, userId: ctx.userId } }, create: { companyId, userId: ctx.userId, chosenTemplateId: chosen }, update: { chosenTemplateId: chosen } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "SignatureDetails", entityId: ctx.userId, action: "chose_design", diff: { templateId: chosen } });
  });
  return mySignature(ctx, { drawPreviews: true });
}

// ---------------------------------------------------------------------
// The drawn signature: the person's own, never the business's
// ---------------------------------------------------------------------

export async function getDrawnSignature(ctx: RequestContext) {
  const row = await db.drawnSignature.findUnique({ where: { userId: ctx.userId } });
  return { image: row ? `data:image/png;base64,${Buffer.from(row.png).toString("base64")}` : null, updatedAt: row?.updatedAt ?? null };
}

export async function saveDrawnSignature(ctx: RequestContext, dataUrl: string) {
  const png = pngFromDataUrl(dataUrl);
  if (!png) throw badRequest("That signature didn't come through. Draw it again.");
  const { width, height } = pngSize(png);
  await db.$transaction(async (tx) => {
    const before = await tx.drawnSignature.findUnique({ where: { userId: ctx.userId }, select: { userId: true } });
    await tx.drawnSignature.upsert({ where: { userId: ctx.userId }, create: { userId: ctx.userId, png: new Uint8Array(png), width, height }, update: { png: new Uint8Array(png), width, height } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, entityType: "DrawnSignature", entityId: ctx.userId, action: before ? "redrawn" : "drawn", diff: { width, height } });
  });
  return getDrawnSignature(ctx);
}

export async function removeDrawnSignature(ctx: RequestContext) {
  await db.$transaction(async (tx) => {
    const removed = await tx.drawnSignature.deleteMany({ where: { userId: ctx.userId } });
    if (removed.count) await audit(tx, { blockId: MOD, actorId: ctx.userId, entityType: "DrawnSignature", entityId: ctx.userId, action: "removed" });
  });
  return { image: null, updatedAt: null };
}
