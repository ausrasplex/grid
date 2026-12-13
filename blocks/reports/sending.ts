// Sending a report (docs/reports-block.md "Sending"), the same way as a
// quote: Send emails it (the PDF attached, with email tracking) or marks it
// sent for you to send yourself. Either way that version is frozen as Rev A
// (then B…) with its PDF kept, and its items go on the job's Checklist.
// Edit makes a new draft revision; Email it sends the last version again.

import "server-only";
import { app, badRequest, conflict, forbidden, notFound, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, saveGeneratedFile, type Prisma } from "@grid/db";
import { myTickets, ticketTypeName } from "@grid/block-credentials";
import { getClient } from "@grid/block-clients";
import { reportSettings } from "./lists";
import { REPORT_DOC_TYPE, buildDocData, renderReportPdf, reportPdfFile, snapshotOf } from "./pdf";
import { getReport, revisionLetter } from "./service";

const MOD = "reports";

export interface SendInput {
  how: "email" | "manual";
  to?: string;
  message?: string;
  /** A signature design picked just for this one. */
  signatureDesignId?: string | null;
}

const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] ?? null;

/** The client's email address and name, for the Send box. */
export async function reportClientEmail(ctx: RequestContext, projectId: string, clientId: string | null) {
  const client = clientId && ctx.permissions.has("clients.view") ? await getClient(ctx, clientId).catch(() => null) : null;
  void projectId;
  return { email: client?.email ?? client?.business?.email ?? null, name: client?.name ?? null };
}

/** The report email (Settings › Email templates, `reports.sentEmail`), with the PDF attached and tracked. */
async function emailReport(
  ctx: RequestContext,
  input: { to: string; message: string | null; signatureDesignId?: string | null; pdf: Buffer; filename: string; reportId: string; projectId: string; number: string; revision: string; title: string; jobName: string; itemCount: number; clientName: string | null },
) {
  const companyId = requireCompany(ctx);
  if (!(await app().mail.configured({ companyId }))) throw badRequest("Email isn't set up yet (Settings › Domain & mail server). Choose \"I'll send it\" and send the PDF yourself.");
  const sender = await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true, email: true } });
  const usualWords = `Please find attached our report ${input.number} for ${input.jobName}.`;
  await app().mail.send(
    {
      to: input.to,
      replyTo: sender?.email ?? undefined,
      subject: `Report ${input.number}: ${input.title}`,
      text: `Hi ${firstName(input.clientName) ?? "there"},\n\n${input.message || usualWords}\n\nThe report is attached as a PDF.\n\n${sender?.name ?? ""}`.trim(),
      attachments: [{ filename: input.filename, content: new Uint8Array(input.pdf), contentType: "application/pdf" }],
      // When the client opens it (docs/business-email.md "Email tracking"): the report's Emails card and Settings › Activity.
      track: { blockId: MOD, recordId: input.reportId, kind: `Report ${input.number} Rev ${input.revision}`, projectId: input.projectId, sentById: ctx.userId },
      // {signature}: the sender's, with the design they picked.
      signature: { userId: ctx.userId, designId: input.signatureDesignId ?? null },
      template: {
        type: "reports.sentEmail",
        values: {
          client_name: input.clientName,
          client_first_name: firstName(input.clientName),
          message: input.message || usualWords,
          sender_name: sender?.name ?? null,
          sender_email: sender?.email ?? null,
          report_number: input.number,
          report_revision: `Rev ${input.revision}`,
          report_title: input.title,
          report_item_count: String(input.itemCount),
          job_name: input.jobName,
        },
      },
    },
    { companyId },
  );
}

/**
 * Sends the draft: draws its PDF, emails it (or not), then freezes it as the
 * next revision with the PDF kept. If the email fails nothing changes, so it
 * can be tried again.
 */
export async function sendReport(ctx: RequestContext, reportId: string, input: SendInput) {
  const companyId = requireCompany(ctx);
  const { report, job } = await getReport(ctx, reportId);
  if (report.status !== "DRAFT") throw conflict("This report has already been sent. Tap Edit to make a new revision.");
  if (job.archivedAt) throw badRequest("This job is archived: restore it to send the report");
  if (!report.items.length && !report.sections.length) throw badRequest("Add a Section or an item before sending");
  if (input.how === "email" && !input.to) throw badRequest("Who should it go to?");
  const revision = report.revisionNumber + 1;
  const letter = revisionLetter(revision)!;
  const data = await buildDocData(ctx, report, job, { sending: true, revision });
  const { pdf, templateVersionId } = await renderReportPdf(companyId, data, report.templateId, report.preparedByName, report.preparedById);
  const filename = `${report.number} Rev ${letter} ${data.title}.pdf`;
  const clientName = data.client?.name ?? null;
  if (input.how === "email") {
    await emailReport(ctx, { to: input.to!, message: input.message ?? null, signatureDesignId: input.signatureDesignId ?? null, pdf, filename, reportId: report.id, projectId: report.projectId, number: report.number, revision: letter, title: data.title, jobName: job.name, itemCount: report.items.length, clientName });
  }
  await db.$transaction(async (tx) => {
    const file = await saveGeneratedFile(tx, { companyId, userId: ctx.userId, blockId: MOD, data: pdf, mime: "application/pdf", name: filename, ext: "pdf" });
    await tx.reportRevision.create({
      data: {
        reportId: report.id,
        companyId,
        revision,
        snapshot: snapshotOf(data) as unknown as Prisma.InputJsonValue,
        pdfFileId: file.id,
        templateVersionId,
        sentHow: input.how === "email" ? "EMAIL" : "MANUAL",
        sentTo: input.how === "email" ? input.to! : null,
        sentById: ctx.userId,
      },
    });
    await tx.report.update({ where: { id: report.id }, data: { status: "ISSUED", revision, issuedAt: new Date(), issuedById: ctx.userId } });
    const { recordRendered } = await import("@grid/block-templates/documents");
    await recordRendered(tx, { companyId, docType: REPORT_DOC_TYPE, recordId: report.id, templateVersionId, fileId: file.id, userId: ctx.userId });
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      projectId: report.projectId,
      entityType: "Report",
      entityId: report.id,
      action: "sent",
      diff: { number: report.number, revision: `Rev ${letter}`, how: input.how, to: input.to ?? null, items: report.items.length },
    });
  });
  // Its items go on the job's Checklist (the Checklist Block listens; docs/reports-block.md "The Checklist").
  const settings = await reportSettings(companyId);
  await app().events.emit(
    "reports.issued",
    { reportId: report.id, projectId: report.projectId, addToChecklist: settings.addToChecklist, items: report.items.map((item, index) => ({ id: item.id, title: data.items[index]?.title ?? item.title })) },
    { emittedBy: MOD, companyId, actorId: ctx.userId },
  );
  return { id: report.id, revision: letter };
}

/** Edit after sending: back to a draft, which goes out as the next revision. Sent versions stay as they were. */
export async function reopenReport(ctx: RequestContext, reportId: string) {
  const companyId = requireCompany(ctx);
  const { report, job } = await getReport(ctx, reportId);
  if (report.status !== "ISSUED") throw conflict("This report is already a draft");
  if (job.archivedAt) throw badRequest("This job is archived: restore it to change its reports");
  await db.$transaction(async (tx) => {
    await tx.report.update({ where: { id: report.id }, data: { status: "DRAFT" } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "Report", entityId: report.id, action: "reopened", diff: { number: report.number, next: `Rev ${revisionLetter(report.revisionNumber + 1)}` } });
  });
  return { id: report.id };
}

/** Emails the last sent version again (it was sent by hand, or to someone else too). */
export async function emailAgain(ctx: RequestContext, reportId: string, input: { to: string; message?: string; signatureDesignId?: string | null }) {
  const companyId = requireCompany(ctx);
  const { report, job } = await getReport(ctx, reportId);
  if (report.status !== "ISSUED" || !report.revision) throw conflict("Send the report first");
  const { pdf, filename, title } = await reportPdfFile(ctx, report.id, report.revision);
  const client = await reportClientEmail(ctx, report.projectId, job.clientId);
  await emailReport(ctx, { to: input.to, message: input.message ?? null, signatureDesignId: input.signatureDesignId ?? null, pdf, filename, reportId: report.id, projectId: report.projectId, number: report.number, revision: report.revision, title, jobName: job.name, itemCount: report.items.length, clientName: client.name });
  await db.$transaction(async (tx) => {
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "Report", entityId: report.id, action: "emailed", diff: { number: report.number, revision: `Rev ${report.revision}`, to: input.to } });
  });
  return { sent: true };
}

// ---------------------------------------------------------------- the licence and template

/** The licences the person can put on their report: their own Wallet tickets that have a number. */
export async function licenceChoices(ctx: RequestContext) {
  const tickets = await myTickets(ctx);
  return tickets.filter((ticket) => ticket.number).map((ticket) => ({ id: ticket.id, label: `${ticket.title || ticketTypeName(ticket.type)} ${ticket.number}`, number: ticket.number! }));
}

/** Picks the licence that prints under "Prepared by": only the person who prepared it, from their own Wallet. */
export async function setLicence(ctx: RequestContext, reportId: string, licenceId: string | null) {
  const companyId = requireCompany(ctx);
  const { report } = await getReport(ctx, reportId);
  if (report.status !== "DRAFT") throw conflict("This report has been sent, so it can't be changed");
  if (report.preparedById !== ctx.userId) throw forbidden(`Only ${report.preparedByName} can put their licence on this report`);
  const choice = licenceId ? (await licenceChoices(ctx)).find((ticket) => ticket.id === licenceId) : null;
  if (licenceId && !choice) throw notFound("That licence isn't in your Wallet");
  await db.$transaction(async (tx) => {
    await tx.report.update({ where: { id: report.id }, data: { licenceId: choice?.id ?? null, licenceLabel: choice?.number ?? null } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "Report", entityId: report.id, action: "licence_changed", diff: { number: report.number, licence: choice?.label ?? null } });
  });
  return (await getReport(ctx, report.id)).report;
}

/** The Document templates a report can be drawn with. */
export async function templateChoices(ctx: RequestContext) {
  const { templateChoices: choices } = await import("@grid/block-templates/documents");
  return choices(requireCompany(ctx), REPORT_DOC_TYPE);
}

/** Picks the report's template (null: the business's default). */
export async function setTemplate(ctx: RequestContext, reportId: string, templateId: string | null) {
  const companyId = requireCompany(ctx);
  const { report } = await getReport(ctx, reportId);
  if (report.status !== "DRAFT") throw conflict("This report has been sent, so it can't be changed");
  if (templateId && !(await db.docTemplate.findFirst({ where: { id: templateId, companyId, docType: REPORT_DOC_TYPE, deletedAt: null }, select: { id: true } }))) throw notFound("That template isn't there any more");
  await db.$transaction(async (tx) => {
    await tx.report.update({ where: { id: report.id }, data: { templateId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: report.projectId, entityType: "Report", entityId: report.id, action: "template_changed", diff: { number: report.number, templateId } });
  });
  return (await getReport(ctx, report.id)).report;
}
