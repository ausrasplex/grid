// Invoices (docs/invoices-block.md). Grid is always the master record:
// every invoice is made and approved here. Settings › Invoicing › Send with
// decides who numbers it, sends it and tracks payment (Grid, Xero, or Grid
// with a copy in Xero). The xero Block does its part through the events
// this emits and the functions at the end of this file (index.ts).

import { app, badRequest, conflict, hasStandardsLibrary, lineStandardText, notFound, readLineStandards, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, saveGeneratedFile, type Prisma, type Tx } from "@grid/db";
import { getProject } from "@grid/block-projects";
import { getClient, quoteDetails } from "@grid/block-clients";
import { acceptedQuotesForJob, formatMoney, priceMaterialsFor, taxSettings } from "@grid/block-quotes";
import { emailTrail } from "@grid/block-sending";
import { formatNumber, invoiceTotals, isoDay, isOverdue, paymentStatus, type InvoiceSnapshot } from "./maths";
import { invoiceEmailValues } from "./email-values";
import { sendAgainMessage } from "./resend-email";
import { attachmentsFor, carryAttachments, copyAttachments, isAttachmentFile } from "./attachments";
import { filesLinkEmailLines, linkView, makeLink } from "./files-link";
import { addRecipient } from "./files-link-rules";
import type { InvoiceDocData } from "./doc/values";
import type { ApproveInput, LineInput, MaterialLinesInput, PaymentInput, SettingsInput, UpdateInput } from "./validation";

const MOD = "invoices";
/** Settings › Document templates (docs/invoices-block.md §3b). */
export const INVOICE_DOC_TYPE = "invoices.invoice";
const DAY = 86_400_000;
const cents = (amount: Prisma.Decimal | number | null | undefined) => (amount == null ? 0 : Math.round(Number(amount) * 100));
const dollars = (value: number) => Math.round(value) / 100;
const shortDay = (date: Date) => date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
/** Midnight at the start of a "YYYY-MM-DD" day, in the server's time zone. */
const dayStart = (text: string) => {
  const [year, month, dayOfMonth] = text.split("-").map(Number);
  return new Date(year!, month! - 1, dayOfMonth!);
};
const today = () => dayStart(isoDay(new Date()));

/** Payment details always come with an invoice, so the totals, client and job read the same everywhere. */
const withLines = { lines: { orderBy: { sort: "asc" } }, payments: { orderBy: { paidOn: "asc" } } } as const;
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof withLines }>;

/** A request context for work done without a person on a screen (a finished job, Xero). */
export function systemContext(companyId: string, userId: string | null): RequestContext {
  return { userId: userId ?? "", companyId, permissions: new Set(), enabledBlocks: new Set(app().registry.blocks.map((block) => block.id)), solo: true } as unknown as RequestContext;
}

async function emit(event: string, payload: Record<string, unknown>, companyId: string, actorId: string | null) {
  await app().events.emit(event, payload, { emittedBy: MOD, companyId, actorId });
}

async function logEvent(tx: Tx, invoiceId: string, type: string, byUserId: string | null, note?: string | null) {
  await tx.invoiceEvent.create({ data: { invoiceId, type, byUserId, note: note ?? null } });
}

async function ownInvoice(tx: Tx, companyId: string, id: string): Promise<InvoiceRow> {
  // Deleted ones (Recently deleted) are only for Settings › Recently deleted.
  const invoice = await tx.invoice.findFirst({ where: { id, companyId, deletedAt: null }, include: withLines });
  if (!invoice) throw notFound("Invoice not found");
  return invoice;
}

/** A draft's lines as the maths wants them. */
const mathLines = (lines: InvoiceRow["lines"]) => lines.map((line) => ({ qty: Number(line.qty), unitCents: cents(line.unitPrice), taxLabel: line.taxLabel, taxRate: Number(line.taxRate) }));

/** The total an invoice adds up to: frozen once approved, else from its lines. */
function totalOf(invoice: InvoiceRow) {
  const snapshot = invoice.snapshot as unknown as InvoiceSnapshot | null;
  return snapshot ? snapshot.totals.totalCents : invoiceTotals(mathLines(invoice.lines), invoice.pricesIncludeTax).totalCents;
}

// ---------------------------------------------------------------------
// Settings › Invoicing
// ---------------------------------------------------------------------

export async function settingsFor(companyId: string, tx: Tx = db) {
  return (await tx.invoiceSettings.findUnique({ where: { companyId } })) ?? tx.invoiceSettings.upsert({ where: { companyId }, create: { companyId }, update: {} });
}

/** Xero is "Xero's own default prefix": a copy in Xero with it could clash with invoices made in Xero. */
const XERO_DEFAULT_PREFIX = "INV-";

export async function getSettings(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const settings = await settingsFor(companyId);
  return {
    prefix: settings.prefix,
    nextNumber: settings.nextNumber,
    dueDays: settings.dueDays,
    draftOnComplete: settings.draftOnComplete,
    documentTitle: settings.documentTitle,
    paymentDetails: settings.paymentDetails,
    footerNote: settings.footerNote,
    sendWith: settings.sendWith,
    receiptOnPaid: settings.receiptOnPaid,
    receiptTitle: settings.receiptTitle,
    receiptMessage: settings.receiptMessage,
    /** Attachments (§3d): take the GPS position out of photos; how long the files link works once paid. */
    removePhotoLocation: settings.removePhotoLocation,
    filesLinkDaysAfterPaid: settings.filesLinkDaysAfterPaid,
    /** The Xero choices only show while the Xero Block is on. */
    xeroAvailable: ctx.enabledBlocks.has("xero"),
    xeroDefaultPrefix: XERO_DEFAULT_PREFIX,
    nextNumberLooksLike: formatNumber(settings.prefix, settings.nextNumber),
  };
}
export type SettingsView = Awaited<ReturnType<typeof getSettings>>;

export async function saveSettings(ctx: RequestContext, input: SettingsInput) {
  const companyId = requireCompany(ctx);
  if (input.sendWith !== "GRID" && !ctx.enabledBlocks.has("xero")) throw badRequest("Turn the Xero Block on in the Store first, then connect Xero in Settings › Xero.");
  await db.$transaction(async (tx) => {
    const before = await settingsFor(companyId, tx);
    // Never go back to a number already used: that would clash.
    const used = await tx.invoice.findMany({ where: { companyId, number: { startsWith: input.prefix } }, select: { number: true } });
    const highest = used.reduce((top, row) => {
      const tail = Number(row.number!.slice(input.prefix.length));
      return Number.isInteger(tail) && tail > top ? tail : top;
    }, 0);
    if (input.nextNumber <= highest) throw badRequest(`${formatNumber(input.prefix, highest)} has already been used. Start at ${highest + 1} or higher.`);
    await tx.invoiceSettings.update({ where: { companyId }, data: input });
    const changed = Object.fromEntries(Object.entries(input).filter(([key, value]) => value !== undefined && (before as Record<string, unknown>)[key] !== value));
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "InvoiceSettings", entityId: companyId, action: "updated", diff: changed });
  });
  return getSettings(ctx);
}

// ---------------------------------------------------------------------
// Making drafts
// ---------------------------------------------------------------------

/** Tax codes as the editor offers them (from Quotes' Settings › Tax & currency). */
async function taxCodesFor(companyId: string) {
  const settings = await taxSettings(companyId);
  return { settings, codes: settings.codes.filter((code) => !code.deleted).map((code) => ({ id: code.id, label: code.label, name: code.name, rate: code.rate, active: code.active })) };
}

/**
 * A draft for a job: what its accepted quotes agreed (docs/invoices-block.md
 * §1), or no lines when nothing's been accepted yet.
 */
async function makeDraft(companyId: string, userId: string | null, projectId: string, options: { fromQuotes: boolean; auto: boolean }) {
  const job = await getProject(systemContext(companyId, userId), projectId);
  const quotes = options.fromQuotes ? await acceptedQuotesForJob(companyId, projectId) : [];
  // Prices with or without tax: the quotes', or (quotes that differ) without, worked out per line.
  const includeTax = quotes.length > 0 && quotes.every((quote) => quote.pricesIncludeTax);
  const lines = quotes.flatMap((quote) =>
    quote.lines.map((line) => {
      const unitCents = quote.pricesIncludeTax && !includeTax ? Math.round(line.unitCents / (1 + line.taxRate)) : line.unitCents;
      return { ...line, section: quotes.length > 1 ? (line.section ? `${quote.number} · ${line.section}` : quote.number) : line.section, unitCents };
    }),
  );
  const settings = await settingsFor(companyId);
  return db.$transaction(async (tx) => {
    const invoice = await tx.invoice.create({
      data: {
        companyId,
        title: job.name,
        projectId,
        quoteIds: quotes.map((quote) => quote.quoteId),
        clientId: job.clientId ?? quotes.find((quote) => quote.clientId)?.clientId ?? null,
        pricesIncludeTax: includeTax,
        dueDate: new Date(today().getTime() + settings.dueDays * DAY),
        autoMade: options.auto,
        createdById: userId,
        lines: {
          create: lines.map((line, index) => ({
            sort: index,
            section: line.section,
            description: line.description,
            qty: line.qty,
            unit: line.unit,
            unitPrice: dollars(line.unitCents),
            taxCodeId: line.taxCodeId,
            taxLabel: line.taxLabel,
            taxRate: line.taxRate,
            standards: (line.standards ?? []) as unknown as Prisma.InputJsonValue,
          })),
        },
      },
    });
    const total = invoiceTotals(lines, includeTax).totalCents;
    await tx.invoice.update({ where: { id: invoice.id }, data: { totalCents: total } });
    const from = quotes.length ? `from ${quotes.map((quote) => quote.number).join(", ")}` : "with no lines (no accepted quote)";
    await logEvent(tx, invoice.id, "CREATED", userId, options.auto ? `Made when the job was finished, ${from}` : `Made ${from}`);
    await audit(tx, { blockId: MOD, actorId: userId, companyId, projectId, entityType: "Invoice", entityId: invoice.id, action: "created", diff: { auto: options.auto, quotes: quotes.map((quote) => quote.number), lines: lines.length } });
    return invoice;
  });
}

/** New invoice on a job page or the list. */
export async function createForJob(ctx: RequestContext, input: { projectId: string; fromQuotes: boolean }) {
  const companyId = requireCompany(ctx);
  const invoice = await makeDraft(companyId, ctx.userId, input.projectId, { fromQuotes: input.fromQuotes, auto: false });
  await emit("invoices.created", { invoiceId: invoice.id, projectId: input.projectId }, companyId, ctx.userId);
  return { id: invoice.id };
}

/** "projects.completed": a draft for the finished job, when the business wants one and it hasn't got one. */
export async function jobCompleted(payload: { projectId: string }, meta: { companyId: string | null; actorId: string | null }) {
  const companyId = meta.companyId;
  if (!companyId) return;
  const settings = await settingsFor(companyId);
  if (!settings.draftOnComplete) return;
  const existing = await db.invoice.count({ where: { companyId, projectId: payload.projectId, status: { not: "VOID" }, deletedAt: null } });
  if (existing) return;
  const invoice = await makeDraft(companyId, meta.actorId, payload.projectId, { fromQuotes: true, auto: true });
  await emit("invoices.created", { invoiceId: invoice.id, projectId: payload.projectId, auto: true }, companyId, meta.actorId);
}

// ---------------------------------------------------------------------
// Lists and one invoice
// ---------------------------------------------------------------------

export type ListTab = "drafts" | "waiting" | "unpaid" | "overdue" | "paid" | "all";

export async function listInvoices(ctx: RequestContext, options: { tab?: ListTab; q?: string; projectId?: string } = {}) {
  const companyId = requireCompany(ctx);
  const tab = options.tab ?? "all";
  const status: Prisma.InvoiceWhereInput["status"] =
    tab === "drafts" ? "DRAFT" : tab === "waiting" ? "WAITING" : tab === "unpaid" || tab === "overdue" ? { in: ["SENT", "PART_PAID"] } : tab === "paid" ? "PAID" : undefined;
  const words = (options.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const rows = await db.invoice.findMany({
    where: {
      companyId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(tab === "overdue" ? { dueDate: { lt: today() } } : {}),
      ...(options.projectId ? { projectId: options.projectId } : {}),
      AND: words.map((word) => ({ OR: [{ number: { contains: word, mode: "insensitive" as const } }, { title: { contains: word, mode: "insensitive" as const } }] })),
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 300,
  });
  // Copies waiting for Xero show on the Waiting tab too: Grid sent them, Xero hasn't got them yet.
  const copiesWaiting =
    tab === "waiting"
      ? await db.invoice.findMany({ where: { companyId, deletedAt: null, sendWith: "GRID_COPY_XERO", externalId: null, status: { in: ["SENT", "PART_PAID", "PAID"] } }, orderBy: { updatedAt: "desc" }, take: 100 })
      : [];
  const all = [...rows, ...copiesWaiting];
  const clientIds = [...new Set(all.map((row) => row.clientId).filter((id): id is string => !!id))];
  const projectIds = [...new Set(all.map((row) => row.projectId).filter((id): id is string => !!id))];
  const [clients, projects, tax] = await Promise.all([
    db.client.findMany({ where: { companyId, id: { in: clientIds } }, select: { id: true, name: true } }),
    db.project.findMany({ where: { id: { in: projectIds } }, select: { id: true, name: true } }),
    taxSettings(companyId),
  ]);
  const clientName = new Map(clients.map((client) => [client.id, client.name]));
  const jobName = new Map(projects.map((project) => [project.id, project.name]));
  return {
    currency: tax.currency,
    locale: tax.locale,
    rows: all.map((row) => ({
      id: row.id,
      number: row.number,
      title: row.title,
      clientName: row.clientId ? (clientName.get(row.clientId) ?? null) : null,
      jobName: row.projectId ? (jobName.get(row.projectId) ?? null) : null,
      projectId: row.projectId,
      status: row.status,
      sendWith: row.sendWith,
      totalCents: row.totalCents,
      paidCents: row.paidCents,
      dueDate: row.dueDate,
      issueDate: row.issueDate,
      overdue: isOverdue(row.dueDate, row.status),
      copyWaiting: row.sendWith === "GRID_COPY_XERO" && !row.externalId && row.status !== "VOID" && row.status !== "DRAFT",
      externalError: row.externalError,
      updatedAt: row.updatedAt,
    })),
  };
}
export type InvoiceListView = Awaited<ReturnType<typeof listInvoices>>;

/** A job's invoices, for the card at the top of the job page. */
export async function invoicesForJob(ctx: RequestContext, projectId: string) {
  return listInvoices(ctx, { projectId });
}

export async function getInvoice(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(db, companyId, id);
  const [{ settings: tax, codes }, settings, events, client, job] = await Promise.all([
    taxCodesFor(companyId),
    settingsFor(companyId),
    db.invoiceEvent.findMany({ where: { invoiceId: id }, orderBy: { at: "desc" }, take: 50 }),
    invoice.clientId ? getClient(ctx, invoice.clientId) : null,
    invoice.projectId ? db.project.findUnique({ where: { id: invoice.projectId }, select: { id: true, name: true, references: true } }) : null,
  ]);
  const people = await db.user.findMany({ where: { id: { in: [...new Set(events.map((event) => event.byUserId).filter((value): value is string => !!value))] } }, select: { id: true, name: true } });
  const personName = new Map(people.map((person) => [person.id, person.name]));
  const snapshot = invoice.snapshot as unknown as InvoiceSnapshot | null;
  const totals = snapshot?.totals ?? invoiceTotals(mathLines(invoice.lines), invoice.pricesIncludeTax);
  return {
    id: invoice.id,
    number: invoice.number,
    title: invoice.title,
    status: invoice.status,
    sendWith: invoice.sendWith,
    /** What Approve will do now (Settings › Invoicing): drafts only. */
    sendWithNow: settings.sendWith,
    xeroOn: ctx.enabledBlocks.has("xero"),
    pricesIncludeTax: invoice.pricesIncludeTax,
    issueDate: invoice.issueDate ? isoDay(invoice.issueDate) : null,
    dueDate: invoice.dueDate ? isoDay(invoice.dueDate) : null,
    overdue: isOverdue(invoice.dueDate, invoice.status),
    notes: invoice.notes,
    internalNotes: invoice.internalNotes,
    /** Emails to the client about it, and when they were opened (docs/business-email.md "Email tracking"). */
    emails: await emailTrail(companyId, MOD, invoice.id),
    client: client ? { id: client.id, name: client.label, email: client.email ?? client.business?.email ?? null } : null,
    job: job ? { id: job.id, name: job.name, number: (job.references as { label: string; value: string }[] | null)?.find((reference) => reference.label === "Job no.")?.value ?? null } : null,
    lines: invoice.lines.map((line) => ({
      id: line.id,
      section: line.section,
      description: line.description,
      qty: Number(line.qty),
      unit: line.unit,
      unitPrice: Number(line.unitPrice),
      taxCodeId: line.taxCodeId,
      taxLabel: line.taxLabel,
      taxRate: Number(line.taxRate),
      /** Picked from Materials, and the markup that priced it ("Job 15%"): only for people who see costs. */
      materialId: line.materialId,
      markupLabel: ctx.permissions.has("quotes.costs.view") ? line.markupLabel : null,
      /** Standards it's done to ("As per AS/NZS 3000:2018 Cl 3.7.2"). */
      standards: readLineStandards(line.standards),
    })),
    /** A Standards library is on: lines get Add a Standard. */
    standardsOn: hasStandardsLibrary(ctx),
    frozenLines: snapshot?.lines ?? null,
    totals: { subtotalExCents: totals.subtotalExCents, taxCents: totals.taxCents, totalCents: totals.totalCents },
    paidCents: invoice.paidCents,
    owingCents: Math.max(0, totals.totalCents - invoice.paidCents),
    payments: invoice.payments.map((payment) => ({ id: payment.id, amountCents: cents(payment.amount), paidOn: isoDay(payment.paidOn), method: payment.method, reference: payment.reference, source: payment.source })),
    sentAt: invoice.sentAt,
    sentTo: invoice.sentTo,
    /** The receipt emailed when it was paid (docs/invoices-block.md §3a), and whether one goes by itself. */
    receipt: { sentAt: invoice.receiptSentAt, sentTo: invoice.receiptSentTo, title: settings.receiptTitle, automatic: settings.receiptOnPaid },
    /** Send again (§3c): what the email will say unless changed, and when it last went again. */
    sendAgain: {
      message: snapshot ? sendAgainMessage(snapshot, { status: invoice.status, dueDate: invoice.dueDate, owingCents: Math.max(0, totals.totalCents - invoice.paidCents) }) : null,
      count: invoice.resentCount,
      lastAt: invoice.lastResentAt,
    },
    voidedAt: invoice.voidedAt,
    voidReason: invoice.voidReason,
    hasPdf: !!invoice.pdfFileId,
    /** What goes with it from the job (docs/invoices-block.md §3d), and the private link to them once approved. */
    attachments: await attachmentsFor(invoice.id),
    filesLink: ctx.permissions.has("invoices.send") ? await linkView(companyId, invoice.id) : null,
    /** Settings › Invoicing › Remove location from photos: said on the Attachments card. */
    removePhotoLocation: settings.removePhotoLocation,
    external: invoice.externalProvider || invoice.sendWith === "XERO" || invoice.sendWith === "GRID_COPY_XERO"
      ? { provider: invoice.externalProvider ?? "xero", id: invoice.externalId, number: invoice.externalNumber, url: invoice.externalUrl, status: invoice.externalStatus, error: invoice.externalError, syncedAt: invoice.externalSyncedAt }
      : null,
    events: events.map((event) => ({ id: event.id, type: event.type, note: event.note, at: event.at, by: event.byUserId ? (personName.get(event.byUserId) ?? null) : null })),
    taxCodes: codes,
    currency: tax.currency,
    locale: tax.locale,
    taxName: tax.taxName,
    defaultTaxCodeId: tax.defaultTaxCodeId,
  };
}
export type InvoiceView = Awaited<ReturnType<typeof getInvoice>>;

// ---------------------------------------------------------------------
// Changing a draft
// ---------------------------------------------------------------------

/**
 * Materials as new lines for a draft (Materials part 5 step 3): name, unit
 * and price, from the material's cost and the job's, client's, category or
 * business markup (in the business's order), with tax added when this
 * invoice's prices include it. Saving keeps the cost and markup.
 */
export async function materialLines(ctx: RequestContext, id: string, input: MaterialLinesInput) {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(db, companyId, id);
  if (invoice.status !== "DRAFT") throw conflict("This invoice has been approved. Void it and redo it to change it.");
  const [{ settings, codes }, priced] = await Promise.all([taxCodesFor(companyId), priceMaterialsFor(companyId, { clientId: invoice.clientId, projectId: invoice.projectId }, input.materialIds)]);
  const code = codes.find((candidate) => candidate.id === settings.defaultTaxCodeId) ?? null;
  const showCost = ctx.permissions.has("quotes.costs.view");
  return input.materialIds.flatMap((materialId) => {
    const material = priced.get(materialId);
    if (!material) return [];
    const unitCents = invoice.pricesIncludeTax ? Math.round(material.exTaxCents * (1 + (code?.rate ?? 0))) : material.exTaxCents;
    return [
      {
        materialId,
        description: material.name,
        unit: material.unit,
        unitPrice: unitCents / 100,
        taxCodeId: code?.id ?? null,
        /** "Job 15%", or "At cost: no markup set" / "No cost" (only for people who see costs). */
        markupLabel: showCost ? (material.markup?.label ?? (material.costCents == null ? "No cost: type a price" : "At cost: no markup set")) : null,
        noCost: material.costCents == null,
      },
    ];
  });
}


export async function updateDraft(ctx: RequestContext, id: string, input: UpdateInput) {
  const companyId = requireCompany(ctx);
  const { codes } = await taxCodesFor(companyId);
  if (input.clientId && !(await getClient(ctx, input.clientId))) throw badRequest("That client isn't on your list");
  // Lines from Materials (Materials part 5): the cost and markup are the server's, kept from when each was
  // added, so they never come from the browser and people who can't see costs can't change them.
  const before = await ownInvoice(db, companyId, id);
  const kept = new Map(before.lines.flatMap((line) => (line.materialId ? [[line.materialId, line] as const] : [])));
  const newMaterialIds = input.lines.flatMap((line) => (line.materialId && !kept.has(line.materialId) ? [line.materialId] : []));
  const fresh = await priceMaterialsFor(companyId, { clientId: input.clientId, projectId: before.projectId }, newMaterialIds);
  const lines = input.lines.map((line: LineInput, index) => {
    const code = line.taxCodeId ? codes.find((candidate) => candidate.id === line.taxCodeId) : null;
    if (line.taxCodeId && !code) throw badRequest("That tax rate has been removed: pick another");
    let material: { materialId: string; cost: Prisma.Decimal | number | null; markupPct: Prisma.Decimal | number | null; markupFrom: string | null; markupLabel: string | null } | null = null;
    if (line.materialId) {
      const old = kept.get(line.materialId);
      const priced = fresh.get(line.materialId);
      if (old) material = { materialId: line.materialId, cost: old.cost, markupPct: old.markupPct, markupFrom: old.markupFrom, markupLabel: old.markupLabel };
      else if (priced) material = { materialId: line.materialId, cost: priced.costCents == null ? null : priced.costCents / 100, markupPct: priced.markup?.percent ?? null, markupFrom: priced.markup?.from ?? null, markupLabel: priced.markup?.label ?? (priced.costCents == null ? null : "At cost: no markup set") };
      else throw badRequest(`Line ${index + 1}: that material isn't in your Materials any more. Pick it again.`);
    }
    // A price typed over the worked-out one: say so, rather than a markup that no longer priced it.
    if (material && material.cost != null) {
      const markupPercent = material.markupPct == null ? 0 : Number(material.markupPct);
      const workedOutExCents = Math.round(Number(material.cost) * 100 * (1 + markupPercent / 100));
      const typedExCents = Math.round((input.pricesIncludeTax ? line.unitPrice / (1 + (code?.rate ?? 0)) : line.unitPrice) * 100);
      if (Math.abs(typedExCents - workedOutExCents) > 1) material = { ...material, markupPct: null, markupFrom: "TYPED", markupLabel: "Price typed in" };
    }
    return {
      sort: index,
      section: line.section,
      description: line.description,
      qty: line.qty,
      unit: line.unit,
      unitPrice: line.unitPrice,
      taxCodeId: code?.id ?? null,
      taxLabel: code?.label ?? "",
      taxRate: code?.rate ?? 0,
      materialId: material?.materialId ?? null,
      cost: material?.cost ?? null,
      markupPct: material?.markupPct ?? null,
      markupFrom: material?.markupFrom ?? null,
      markupLabel: material?.markupLabel ?? null,
      standards: (line.standards ?? []) as unknown as Prisma.InputJsonValue,
    };
  });
  await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, id);
    if (invoice.status !== "DRAFT") throw conflict("This invoice has been approved. Void it and redo it to change it.");
    await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
    await tx.invoiceLine.createMany({ data: lines.map((line) => ({ ...line, invoiceId: id })) });
    const total = invoiceTotals(lines.map((line) => ({ qty: line.qty, unitCents: Math.round(line.unitPrice * 100), taxLabel: line.taxLabel, taxRate: Number(line.taxRate) })), input.pricesIncludeTax).totalCents;
    await tx.invoice.update({
      where: { id },
      data: { title: input.title, clientId: input.clientId, pricesIncludeTax: input.pricesIncludeTax, dueDate: input.dueDate ? dayStart(input.dueDate) : null, notes: input.notes, internalNotes: input.internalNotes, totalCents: total },
    });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: id, action: "updated", diff: { title: input.title, lines: lines.length, totalCents: total } });
  });
  return getInvoice(ctx, id);
}


// ---------------------------------------------------------------------
// The document: snapshot and PDF
// ---------------------------------------------------------------------

/** Everything the PDF shows, frozen at Approve (or as the draft stands, for a preview). */
async function buildSnapshot(companyId: string, invoice: InvoiceRow, userId: string | null, number: string | null, issueDate: Date): Promise<InvoiceSnapshot> {
  const ctx = systemContext(companyId, userId);
  const [tax, settings, company, user, client, job] = await Promise.all([
    taxSettings(companyId),
    settingsFor(companyId),
    db.company.findUniqueOrThrow({ where: { id: companyId }, select: { abn: true } }),
    userId ? db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } }) : null,
    invoice.clientId ? getClient(ctx, invoice.clientId) : null,
    invoice.projectId ? getProject(ctx, invoice.projectId).catch(() => null) : null,
  ]);
  const quotes = invoice.quoteIds.length ? await db.quote.findMany({ where: { companyId, id: { in: invoice.quoteIds } }, select: { number: true } }) : [];
  // The business's default Invoice template now: frozen at Approve, so an approved invoice always looks the same.
  const template = await (await import("@grid/block-templates/documents")).chooseTemplate(companyId, INVOICE_DOC_TYPE);
  const lines = mathLines(invoice.lines);
  const totals = invoiceTotals(lines, invoice.pricesIncludeTax);
  return {
    number,
    title: invoice.title,
    documentTitle: settings.documentTitle,
    issueDate: shortDay(issueDate),
    dueDate: invoice.dueDate ? shortDay(invoice.dueDate) : null,
    client: client ? quoteDetails(client) : null,
    siteAddress: job?.site?.address ?? null,
    jobNumber: job?.jobNumber ?? null,
    quoteNumbers: quotes.map((quote) => quote.number),
    lines: invoice.lines.map((line, index) => ({
      section: line.section,
      description: line.description,
      qty: Number(line.qty),
      unit: line.unit,
      unitCents: totals.lines[index]!.unitCents,
      amountCents: totals.lines[index]!.amountCents,
      taxLabel: line.taxLabel,
      taxRate: Number(line.taxRate),
      standards: readLineStandards(line.standards).map(lineStandardText),
    })),
    totals: {
      subtotalExCents: totals.subtotalExCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      taxByCode: totals.taxByCode.map((code) => ({ label: code.label, rate: code.rate, taxCents: code.taxCents })),
    },
    tax: { taxName: tax.taxName, pricesIncludeTax: invoice.pricesIncludeTax, currency: tax.currency, locale: tax.locale, registrationLabel: tax.registrationLabel, registrationNumber: company.abn },
    notes: invoice.notes,
    paymentDetails: settings.paymentDetails,
    footerNote: settings.footerNote,
    preparedBy: { ...(user ? { id: user.id } : {}), name: user?.name ?? "", email: user?.email ?? "" },
    templateVersionId: template.versionId,
  };
}

/**
 * The PDF, drawn with the template version frozen on it (Settings › Document
 * templates). Invoices approved before templates, or whose version has
 * gone, keep the built-in layout (document.tsx). Loaded lazily: it pulls
 * in react-dom/server.
 */
export async function renderInvoicePdf(companyId: string, snapshot: InvoiceSnapshot, draft: boolean): Promise<Buffer> {
  if (snapshot.templateVersionId) {
    const { renderDocumentPdf, templateVersion } = await import("@grid/block-templates/documents");
    if (await templateVersion(companyId, snapshot.templateVersionId)) {
      const data: InvoiceDocData = { snapshot, draft };
      // {signature}: the one kept at Approve, else the preparer's now (drafts).
      return renderDocumentPdf({ companyId, docType: INVOICE_DOC_TYPE, template: { versionId: snapshot.templateVersionId }, data, generatedBy: snapshot.preparedBy.name, signature: snapshot.signature !== undefined ? snapshot.signature : { userId: snapshot.preparedBy.id ?? null } });
    }
  }
  const [{ themeFor, renderPdf, toHtml }, { createElement }, { InvoiceDocument }] = await Promise.all([import("@grid/block-templates"), import("react"), import("./document")]);
  const theme = await themeFor(companyId);
  return renderPdf(await toHtml(createElement(InvoiceDocument, { theme, snapshot, draft })), {
    footer: theme.footerText ?? `${snapshot.documentTitle}${snapshot.number ? ` ${snapshot.number}` : ""}`,
  });
}

/**
 * Makes the approved invoice's PDF and keeps it (once it has its number).
 * Drawn outside any transaction: Chromium takes a few seconds. If it fails,
 * the invoice is still approved and its PDF is drawn from the snapshot
 * when someone asks for it.
 */
async function keepPdf(companyId: string, invoiceId: string, snapshot: InvoiceSnapshot, userId: string | null) {
  const pdf = await renderInvoicePdf(companyId, snapshot, false);
  await db.$transaction(async (tx) => {
    const file = await saveGeneratedFile(tx, { companyId, userId, blockId: MOD, data: pdf, mime: "application/pdf", name: `${snapshot.number ?? "Invoice"}.pdf`, ext: "pdf" });
    await tx.invoice.update({ where: { id: invoiceId }, data: { pdfFileId: file.id } });
    const { recordRendered } = await import("@grid/block-templates/documents");
    await recordRendered(tx, { companyId, docType: INVOICE_DOC_TYPE, recordId: invoiceId, templateVersionId: snapshot.templateVersionId ?? null, fileId: file.id, userId });
  });
  return pdf;
}

/** The PDF bytes: the kept copy, or a preview of the draft marked DRAFT. */
export async function invoicePdfFile(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(db, companyId, id);
  if (invoice.pdfFileId) {
    const { readStoredFile } = await import("@grid/db");
    const file = await db.storedFile.findUniqueOrThrow({ where: { id: invoice.pdfFileId } });
    return { pdf: await readStoredFile(file), filename: `${invoice.number ?? "Invoice"}.pdf`, invoice };
  }
  const frozen = invoice.snapshot as unknown as InvoiceSnapshot | null;
  const snapshot = frozen ?? (await buildSnapshot(companyId, invoice, ctx.userId, null, new Date()));
  return { pdf: await renderInvoicePdf(companyId, snapshot, invoice.status === "DRAFT"), filename: `${invoice.number ?? "Invoice draft"}.pdf`, invoice };
}

/** An invoice for the template editor's preview: as approved, or the draft as it stands. */
export async function invoicePreviewData(ctx: RequestContext, id: string): Promise<InvoiceDocData> {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(db, companyId, id);
  const frozen = invoice.snapshot as unknown as InvoiceSnapshot | null;
  return { snapshot: frozen ?? (await buildSnapshot(companyId, invoice, ctx.userId, null, new Date())), draft: invoice.status === "DRAFT" };
}

/** Who may download a file this Block made: someone who can see invoices in that business. */
export async function canReadInvoiceFile(ctx: RequestContext, fileId: string) {
  if (!ctx.companyId || !ctx.permissions.has("invoices.view")) return false;
  if (await isAttachmentFile(ctx.companyId, fileId)) return true;
  return !!(await db.invoice.findFirst({ where: { companyId: ctx.companyId, pdfFileId: fileId }, select: { id: true } }));
}

// ---------------------------------------------------------------------
// Approve and send
// ---------------------------------------------------------------------

/** The email Grid sends with the PDF attached (Send with Grid, and with a copy in Xero). */
export function invoiceEmail(snapshot: InvoiceSnapshot, options: { message: string | null; payLink: string | null; filesLink?: { url: string; count: number } | null }) {
  const money = (amount: number) => formatMoney(amount, snapshot.tax.currency, snapshot.tax.locale);
  const greeting = snapshot.client?.contactName || snapshot.client?.name || "there";
  const message = options.message || `Please find attached ${snapshot.documentTitle.toLowerCase()} ${snapshot.number ?? ""} for ${snapshot.title}.`.replace("  ", " ");
  const lines = [
    `Hi ${greeting},`,
    "",
    message,
    "",
    `Total: ${money(snapshot.totals.totalCents)} incl. ${snapshot.tax.taxName}`,
    ...(snapshot.dueDate ? [`Due: ${snapshot.dueDate}`] : []),
    ...(options.payLink ? ["", `Pay online:`, options.payLink] : []),
    ...(snapshot.paymentDetails ? ["", "How to pay:", snapshot.paymentDetails] : []),
    ...(options.filesLink ? filesLinkEmailLines(options.filesLink.url, options.filesLink.count) : []),
    "",
    "Reply to this email with any questions.",
    "",
    snapshot.preparedBy.name,
  ];
  return {
    subject: `${snapshot.documentTitle} ${snapshot.number ?? ""}: ${snapshot.title}`.replace("  ", " "),
    text: lines.join("\n"),
    // The business's design (Settings › Email templates); the words above are the fallback.
    template: { type: "invoices.invoiceEmail", values: invoiceEmailValues(snapshot, { message, payLink: options.payLink, filesLink: options.filesLink }) },
  };
}

/**
 * Approve: freeze it, number it (unless Xero numbers it), keep its PDF,
 * then send it, the way Settings › Invoicing › Send with says
 * (docs/invoices-block.md §2–§3).
 */
export async function approveInvoice(ctx: RequestContext, id: string, input: ApproveInput) {
  const companyId = requireCompany(ctx);
  const settings = await settingsFor(companyId);
  const sendWith = settings.sendWith;
  if (sendWith !== "GRID" && !ctx.enabledBlocks.has("xero")) {
    throw conflict("Settings › Invoicing says to use Xero, but the Xero Block is off. Turn it on, or change Send with to Grid.");
  }
  const gridEmails = input.how === "email" && sendWith !== "XERO";
  if (gridEmails && !(await app().mail.configured({ companyId }))) {
    throw badRequest("Email isn't set up on this server yet (Settings › Email). Choose \"I'll send it myself\" and send the PDF yourself.");
  }
  const draft = await ownInvoice(db, companyId, id);
  if (draft.status !== "DRAFT") throw conflict("This invoice has already been approved");
  if (!draft.lines.length) throw badRequest("Add at least one line before approving");
  if (!draft.clientId) throw badRequest("Pick who the invoice is for");
  const issueDate = today();
  const dueDate = draft.dueDate ?? new Date(issueDate.getTime() + settings.dueDays * DAY);
  // The approver's signature, kept with the invoice so its PDF (and receipt) never change.
  const signature = await (await import("@grid/block-templates/signatures")).freezeSignature(companyId, { userId: ctx.userId, designId: input.signatureDesignId ?? null });
  const unnumbered = { ...(await buildSnapshot(companyId, { ...draft, dueDate }, ctx.userId, null, issueDate)), signature };
  const sentNow = sendWith !== "XERO";

  const snapshot = await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, id);
    if (invoice.status !== "DRAFT") throw conflict("This invoice has already been approved");
    if (invoice.updatedAt.getTime() !== draft.updatedAt.getTime()) throw conflict("This invoice was changed just now. Have a look, then approve it again.");
    // Grid's number, unless Xero gives it one (Send with Xero): one atomic step, so two at once never share.
    let number: string | null = null;
    if (sendWith !== "XERO") {
      const after = await tx.invoiceSettings.update({ where: { companyId }, data: { nextNumber: { increment: 1 } } });
      number = formatNumber(after.prefix, after.nextNumber - 1);
      if (await tx.invoice.findFirst({ where: { companyId, number }, select: { id: true } })) {
        throw conflict(`${number} has already been used. Change the next number in Settings › Invoicing.`);
      }
    }
    const snapshot: InvoiceSnapshot = { ...unnumbered, number };
    await tx.invoice.update({
      where: { id },
      data: {
        number,
        status: sentNow ? "SENT" : "WAITING",
        sendWith,
        issueDate,
        dueDate,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        totalCents: snapshot.totals.totalCents,
        approvedAt: new Date(),
        approvedById: ctx.userId,
        sendHow: input.how === "email" ? "EMAIL" : "MANUAL",
        sentTo: input.how === "email" ? input.to! : null,
        sendMessage: input.message,
        sentAt: sentNow ? new Date() : null,
        externalProvider: sendWith === "GRID" ? null : "xero",
        externalError: null,
      },
    });
    await logEvent(tx, id, "APPROVED", ctx.userId, sendWith === "XERO" ? "Handing it to Xero" : `Approved as ${number}`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: id, action: "approved", diff: { number, sendWith, how: input.how, to: input.to ?? null, totalCents: snapshot.totals.totalCents } });
    return snapshot;
  });
  // Xero numbers it: the PDF is made once its number comes back (externalSent).
  const pdf = sentNow ? await keepPdf(companyId, id, snapshot, ctx.userId).catch((error: unknown) => (console.error(`[invoices] PDF for ${id} failed`, error), null)) : null;

  // Attachments (§3d): the invoice's own copies, then the private link to them.
  const filesLink = await shareAttachments(ctx, id, input.how === "email" ? input.to! : null);

  // Xero does its part now (the xero Block): pushes it, numbers and emails
  // it for Send with Xero, or saves the copy's Pay now link. Failing leaves
  // the reason on the invoice and it's tried again in the background.
  await emit("invoices.approved", { invoiceId: id, sendWith, how: input.how }, companyId, ctx.userId);

  if (gridEmails) {
    // The kept PDF, or (if keeping it failed) one drawn again now: the email always goes with it.
    const attachment = pdf ?? (await renderInvoicePdf(companyId, snapshot, false));
    const after = await db.invoice.findUniqueOrThrow({ where: { id }, select: { externalUrl: true } });
    const email = invoiceEmail(snapshot, { message: input.message, payLink: after.externalUrl, filesLink });
    await app().mail.send({
      to: input.to!,
      replyTo: snapshot.preparedBy.email || undefined,
      subject: email.subject,
      text: email.text,
      template: email.template,
      // When the client opens it (docs/business-email.md "Email tracking").
      track: { blockId: MOD, recordId: id, kind: `Invoice ${snapshot.number}`, projectId: draft.projectId, sentById: ctx.userId },
      signature: { userId: ctx.userId, designId: input.signatureDesignId ?? null },
      attachments: [{ filename: `${snapshot.number}.pdf`, content: new Uint8Array(attachment), contentType: "application/pdf" }],
    }, { companyId });
    await db.$transaction((tx) => logEvent(tx, id, "SENT", ctx.userId, `Emailed to ${input.to}`));
  } else if (sendWith !== "XERO") {
    await db.$transaction((tx) => logEvent(tx, id, "SENT", ctx.userId, "Marked sent (you're sending it yourself)"));
  } else if (filesLink && input.how === "email") {
    // Xero emails the invoice, and Xero's email can't carry the link: Grid sends the link on its own.
    await emailFilesLink(ctx, { id, projectId: draft.projectId, title: snapshot.title, documentTitle: snapshot.documentTitle, to: input.to!, link: filesLink, from: snapshot.preparedBy });
  }
  return getInvoice(ctx, id);
}

/**
 * Copies the draft's attachments and makes the files link (Approve). Codes go
 * to where it's emailed, else the client's email. History says what went,
 * what had gone from the job, and how many photos had their location taken out.
 */
async function shareAttachments(ctx: RequestContext, invoiceId: string, emailedTo: string | null): Promise<{ url: string; count: number } | null> {
  const companyId = requireCompany(ctx);
  const result = await copyAttachments(ctx, invoiceId).catch((error: unknown) => {
    console.error(`[invoices] attachments for ${invoiceId} failed`, error);
    return null;
  });
  if (!result || (!result.copied && !result.missing.length)) return null;
  const invoice = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, select: { clientId: true, projectId: true } });
  const client = invoice.clientId ? await getClient(ctx, invoice.clientId).catch(() => null) : null;
  const recipients = addRecipient(addRecipient([], emailedTo), emailedTo ? null : (client?.email ?? client?.business?.email ?? null));
  const note = [
    `${result.copied} attachment${result.copied === 1 ? "" : "s"} copied`,
    result.locationRemoved ? `location taken out of ${result.locationRemoved} photo${result.locationRemoved === 1 ? "" : "s"}` : null,
    result.missing.length ? `left off, gone from the job: ${result.missing.join(", ")}` : null,
  ].filter(Boolean).join("; ");
  return db.$transaction(async (tx) => {
    await logEvent(tx, invoiceId, "ATTACHMENTS", ctx.userId, note);
    if (!result.copied) return null;
    if (!recipients.length) {
      await logEvent(tx, invoiceId, "FILES_LINK", ctx.userId, "No files link: there's no email address for the client to get a code at");
      return null;
    }
    const url = await makeLink(tx, { companyId, invoiceId, recipients, userId: ctx.userId });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: invoiceId, action: "files_link_made", diff: { attachments: result.copied, codesTo: recipients } });
    return { url, count: result.copied };
  });
}

/** Send with Xero: the files link in its own email from the business (Xero's email can't carry it). */
async function emailFilesLink(ctx: RequestContext, input: { id: string; projectId: string | null; title: string; documentTitle: string; to: string; link: { url: string; count: number }; from: { name: string; email: string } }) {
  const companyId = requireCompany(ctx);
  try {
    await app().mail.send(
      {
        to: input.to,
        replyTo: input.from.email || undefined,
        subject: `Photos and files for ${input.title}`,
        text: [`Hi,`, "", `Your ${input.documentTitle.toLowerCase()} for ${input.title} is on its way in a separate email.`, ...filesLinkEmailLines(input.link.url, input.link.count), "", input.from.name].join("\n"),
        template: {
          type: "invoices.filesEmail",
          values: { document_title: input.documentTitle, invoice_title: input.title, files_link: input.link.url, files_count: String(input.link.count), sender_name: input.from.name || null, sender_email: input.from.email || null },
        },
        track: { blockId: MOD, recordId: input.id, kind: "Files link", projectId: input.projectId, sentById: ctx.userId },
        signature: { userId: ctx.userId },
      },
      { companyId },
    );
    await db.$transaction((tx) => logEvent(tx, input.id, "FILES_LINK", ctx.userId, `Files link emailed to ${input.to}`));
  } catch (error) {
    await db.$transaction((tx) => logEvent(tx, input.id, "FILES_LINK", ctx.userId, `Couldn't email the files link: ${(error as Error).message}`));
  }
}

/** Try Xero again now (the invoice page's Try again). */
export async function retryExternal(ctx: RequestContext, id: string) {
  const companyId = requireCompany(ctx);
  const invoice = await ownInvoice(db, companyId, id);
  if (!invoice.sendWith || invoice.sendWith === "GRID" || invoice.status === "DRAFT") throw conflict("This invoice doesn't go to Xero");
  if (!ctx.enabledBlocks.has("xero")) throw conflict("The Xero Block is off. Turn it on in the Store first.");
  await emit("invoices.retry", { invoiceId: id }, companyId, ctx.userId);
  return getInvoice(ctx, id);
}

// ---------------------------------------------------------------------
// Payments (Send with Grid) and voiding
// ---------------------------------------------------------------------

async function settlePayments(tx: Tx, invoiceId: string) {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: withLines });
  const paid = invoice.payments.reduce((total, payment) => total + cents(payment.amount), 0);
  const status = invoice.status === "VOID" || invoice.status === "WAITING" ? invoice.status : paymentStatus(totalOf(invoice), paid);
  await tx.invoice.update({ where: { id: invoiceId }, data: { paidCents: paid, status } });
  return { before: invoice.status, status, paid };
}

export async function addPayment(ctx: RequestContext, id: string, input: PaymentInput) {
  const companyId = requireCompany(ctx);
  const result = await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, id);
    if (invoice.sendWith !== "GRID") throw conflict("Payments for this invoice come from Xero. Reconcile it in Xero and Grid will catch up.");
    if (invoice.status !== "SENT" && invoice.status !== "PART_PAID") throw conflict(invoice.status === "PAID" ? "This invoice is already paid" : "Payments go on approved invoices");
    const payment = await tx.invoicePayment.create({
      data: { invoiceId: id, companyId, amount: input.amount, paidOn: dayStart(input.paidOn), method: input.method, reference: input.reference, source: "GRID", createdById: ctx.userId },
    });
    const settled = await settlePayments(tx, id);
    await logEvent(tx, id, settled.status === "PAID" ? "PAID" : "PAYMENT", ctx.userId, `${formatMoney(Math.round(input.amount * 100))} on ${shortDay(dayStart(input.paidOn))}`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "InvoicePayment", entityId: payment.id, action: "created", diff: { invoice: invoice.number, amount: input.amount } });
    return settled;
  });
  if (result.status === "PAID") await emit("invoices.paid", { invoiceId: id }, companyId, ctx.userId);
  return getInvoice(ctx, id);
}

export async function deletePayment(ctx: RequestContext, id: string, paymentId: string) {
  const companyId = requireCompany(ctx);
  await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, id);
    const payment = invoice.payments.find((candidate) => candidate.id === paymentId);
    if (!payment) throw notFound("Payment not found");
    if (payment.source !== "GRID") throw conflict("This payment came from Xero. Remove it in Xero.");
    await tx.invoicePayment.delete({ where: { id: paymentId } });
    await settlePayments(tx, id);
    await logEvent(tx, id, "PAYMENT", ctx.userId, `Removed a payment of ${formatMoney(cents(payment.amount))}`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "InvoicePayment", entityId: paymentId, action: "deleted", diff: { invoice: invoice.number, amount: Number(payment.amount) } });
  });
  return getInvoice(ctx, id);
}

/**
 * Void (and its Xero copy). An invoice with payments is locked, in Grid and
 * Xero. "Void and redo" opens a new draft with the same lines.
 */
export async function voidInvoice(ctx: RequestContext, id: string, input: { reason: string | null; redo: boolean }) {
  const companyId = requireCompany(ctx);
  const redoId = await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, id);
    if (invoice.status === "DRAFT") throw conflict("A draft can just be deleted");
    if (invoice.status === "VOID") throw conflict("This invoice is already voided");
    if (invoice.payments.length || invoice.paidCents > 0) throw conflict("This invoice has payments, so it's locked. Take the payments off first (in Xero, for a Xero invoice).");
    await tx.invoice.update({ where: { id }, data: { status: "VOID", voidedAt: new Date(), voidReason: input.reason } });
    await logEvent(tx, id, "VOIDED", ctx.userId, input.reason);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: id, action: "voided", diff: { number: invoice.number, reason: input.reason } });
    if (!input.redo) return null;
    const redo = await tx.invoice.create({
      data: {
        companyId,
        title: invoice.title,
        projectId: invoice.projectId,
        quoteIds: invoice.quoteIds,
        clientId: invoice.clientId,
        pricesIncludeTax: invoice.pricesIncludeTax,
        dueDate: invoice.dueDate,
        notes: invoice.notes,
        internalNotes: invoice.internalNotes,
        redoOfId: invoice.id,
        totalCents: invoice.totalCents,
        createdById: ctx.userId,
        lines: { create: invoice.lines.map(({ id: _id, invoiceId: _invoiceId, standards, ...line }) => ({ ...line, standards: (standards ?? []) as unknown as Prisma.InputJsonValue })) },
      },
    });
    await carryAttachments(tx, invoice.id, redo.id, ctx.userId);
    await logEvent(tx, redo.id, "REDO", ctx.userId, `Redoing ${invoice.number ?? "a voided invoice"}`);
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: redo.id, action: "created", diff: { redoOf: invoice.number } });
    return redo.id;
  });
  await emit("invoices.voided", { invoiceId: id }, companyId, ctx.userId);
  return { id, redoId };
}

// ---------------------------------------------------------------------
// For the xero Block (index.ts): what to send, and what came back.
// No person on a screen here, so these take the business's id.
// ---------------------------------------------------------------------

export interface InvoiceToSend {
  id: string;
  companyId: string;
  number: string | null;
  title: string;
  status: string;
  sendWith: "GRID" | "XERO" | "GRID_COPY_XERO";
  sendHow: "EMAIL" | "MANUAL";
  sentTo: string | null;
  issueDate: string;
  dueDate: string | null;
  pricesIncludeTax: boolean;
  /** The job number or the quote numbers, for Xero's Reference. */
  reference: string | null;
  client: { id: string; name: string; email: string | null; phone: string | null; abn: string | null } | null;
  lines: { description: string; qty: number; unitCents: number; taxCodeId: string | null; taxLabel: string; taxRate: number }[];
  totalCents: number;
  externalId: string | null;
}

/** An approved invoice, as an accounting system needs it. Null when it's a draft or doesn't go there. */
export async function invoiceToSend(companyId: string, invoiceId: string): Promise<InvoiceToSend | null> {
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, companyId, deletedAt: null }, include: withLines });
  if (!invoice || !invoice.sendWith || invoice.sendWith === "GRID" || invoice.status === "DRAFT") return null;
  const snapshot = invoice.snapshot as unknown as InvoiceSnapshot;
  const client = invoice.clientId ? await getClient(systemContext(companyId, null), invoice.clientId) : null;
  const details = client ? quoteDetails(client) : null;
  return {
    id: invoice.id,
    companyId,
    number: invoice.number,
    title: invoice.title,
    status: invoice.status,
    sendWith: invoice.sendWith,
    sendHow: invoice.sendHow === "EMAIL" ? "EMAIL" : "MANUAL",
    sentTo: invoice.sentTo,
    issueDate: isoDay(invoice.issueDate ?? new Date()),
    dueDate: invoice.dueDate ? isoDay(invoice.dueDate) : null,
    pricesIncludeTax: invoice.pricesIncludeTax,
    reference: [snapshot.jobNumber ? `Job ${snapshot.jobNumber}` : null, snapshot.title].filter(Boolean).join(" · ").slice(0, 255) || null,
    client: client && details ? { id: client.id, name: details.businessName && !client.business ? details.businessName : client.business ? client.business.name : client.name, email: details.email, phone: details.phone, abn: details.abn } : null,
    lines: invoice.lines.map((line) => ({ description: line.description, qty: Number(line.qty), unitCents: cents(line.unitPrice), taxCodeId: line.taxCodeId, taxLabel: line.taxLabel, taxRate: Number(line.taxRate) })),
    totalCents: snapshot.totals.totalCents,
    externalId: invoice.externalId,
  };
}

/** Why it isn't in Xero yet (or null once it is), shown on the invoice. */
export async function setExternalError(companyId: string, invoiceId: string, message: string | null) {
  await db.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, companyId }, select: { externalError: true } });
    if (!invoice || invoice.externalError === message) return;
    await tx.invoice.update({ where: { id: invoiceId }, data: { externalError: message } });
    if (message) await logEvent(tx, invoiceId, "WAITING", null, message);
  });
}

/** It's in Xero now: keep the link (and, Send with Xero, the number Xero gave it). */
export async function externalCreated(companyId: string, invoiceId: string, input: { provider: string; externalId: string; externalNumber: string | null; externalStatus: string | null; externalUrl?: string | null }) {
  await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, invoiceId);
    let number = invoice.number;
    if (invoice.sendWith === "XERO" && !invoice.number && input.externalNumber) {
      const clash = await tx.invoice.findFirst({ where: { companyId, number: input.externalNumber, id: { not: invoiceId } }, select: { id: true } });
      if (clash) throw conflict(`Xero numbered it ${input.externalNumber}, which another invoice in Grid already has`);
      number = input.externalNumber;
    }
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { externalProvider: input.provider, externalId: input.externalId, externalNumber: input.externalNumber, externalStatus: input.externalStatus, externalUrl: input.externalUrl ?? invoice.externalUrl, externalError: null, externalSyncedAt: new Date(), number },
    });
    await logEvent(tx, invoiceId, "EXTERNAL", null, invoice.sendWith === "XERO" ? `In Xero as ${input.externalNumber ?? "an invoice"}` : "Copy made in Xero");
  });
}

/** Xero has the invoice's Pay now link (the copy mode puts it in Grid's email). */
export async function setExternalUrl(companyId: string, invoiceId: string, url: string | null) {
  await db.invoice.updateMany({ where: { id: invoiceId, companyId }, data: { externalUrl: url } });
}

/** Send with Xero: Xero has emailed it (or it's marked sent there). It's sent now, with its number on Grid's PDF. */
export async function externalSent(companyId: string, invoiceId: string, note: string) {
  const sent = await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, invoiceId);
    if (invoice.status !== "WAITING") return null;
    const snapshot = { ...(invoice.snapshot as unknown as InvoiceSnapshot), number: invoice.number };
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "SENT", sentAt: new Date(), snapshot: snapshot as unknown as Prisma.InputJsonValue, externalError: null } });
    await logEvent(tx, invoiceId, "SENT", null, note);
    return { snapshot, approvedById: invoice.approvedById };
  });
  if (sent) await keepPdf(companyId, invoiceId, sent.snapshot, sent.approvedById).catch((error: unknown) => console.error(`[invoices] PDF for ${invoiceId} failed`, error));
}

/**
 * What Xero says about it now: its status, and its payments (Grid shows
 * them and works out Part paid and Paid). Voided in Xero, voided in Grid.
 */
export async function applyExternalState(
  companyId: string,
  invoiceId: string,
  input: { externalStatus: string; voided: boolean; paidInFull?: boolean; payments: { externalId: string; amountCents: number; paidOn: string; reference: string | null }[] },
) {
  const result = await db.$transaction(async (tx) => {
    const invoice = await ownInvoice(tx, companyId, invoiceId);
    if (invoice.status === "DRAFT") return null;
    const seen = new Set(input.payments.map((payment) => payment.externalId));
    for (const payment of input.payments) {
      await tx.invoicePayment.upsert({
        where: { invoiceId_externalId: { invoiceId, externalId: payment.externalId } },
        create: { invoiceId, companyId, amount: dollars(payment.amountCents), paidOn: dayStart(payment.paidOn), reference: payment.reference, method: "Xero", source: "XERO", externalId: payment.externalId },
        update: { amount: dollars(payment.amountCents), paidOn: dayStart(payment.paidOn), reference: payment.reference },
      });
    }
    // Payments taken off in Xero come off in Grid.
    await tx.invoicePayment.deleteMany({ where: { invoiceId, source: "XERO", externalId: { notIn: [...seen] } } });
    const added = input.payments.filter((payment) => !invoice.payments.some((existing) => existing.externalId === payment.externalId));
    await tx.invoice.update({ where: { id: invoiceId }, data: { externalStatus: input.externalStatus, externalSyncedAt: new Date() } });
    let settled = await settlePayments(tx, invoiceId);
    // Xero says paid: it is, even if its rounding of the tax differs from Grid's by a cent.
    if (input.paidInFull && settled.status !== "PAID" && settled.status !== "VOID" && settled.status !== "WAITING") {
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: "PAID" } });
      settled = { ...settled, status: "PAID" };
    }
    if (input.voided && invoice.status !== "VOID") {
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: "VOID", voidedAt: new Date(), voidReason: "Voided in Xero" } });
      await logEvent(tx, invoiceId, "VOIDED", null, "Voided in Xero");
      return { ...settled, status: "VOID" as const };
    }
    for (const payment of added) await logEvent(tx, invoiceId, "PAYMENT", null, `${formatMoney(payment.amountCents)} paid (from Xero)`);
    if (settled.status === "PAID" && settled.before !== "PAID") await logEvent(tx, invoiceId, "PAID", null, "Paid in full (from Xero)");
    if (added.length || settled.status !== settled.before) {
      await audit(tx, { blockId: MOD, actorId: null, companyId, projectId: invoice.projectId, entityType: "Invoice", entityId: invoiceId, action: "synced", diff: { from: "xero", status: settled.status, paidCents: settled.paid } });
    }
    return settled;
  });
  if (result?.status === "PAID" && result.before !== "PAID") await emit("invoices.paid", { invoiceId }, companyId, null);
}

/** Invoices whose state Xero should be asked about: in Xero and not yet paid or voided, plus ones still waiting to get there. */
export async function invoicesToCheck(companyId: string) {
  const rows = await db.invoice.findMany({
    where: {
      companyId,
      sendWith: { in: ["XERO", "GRID_COPY_XERO"] },
      OR: [{ externalId: { not: null }, status: { in: ["SENT", "PART_PAID", "WAITING"] } }, { externalId: null, status: { notIn: ["DRAFT", "VOID"] } }],
    },
    select: { id: true, externalId: true, status: true },
    take: 1000,
  });
  // Waiting: not in Xero yet, or in Xero but not sent from there yet (Send with Xero).
  return { inXero: rows.filter((row) => row.externalId).map((row) => ({ id: row.id, externalId: row.externalId! })), waiting: rows.filter((row) => !row.externalId || row.status === "WAITING").map((row) => row.id) };
}

/** The invoice behind an id in Xero (webhooks). */
export async function invoiceByExternalId(provider: string, externalId: string) {
  return db.invoice.findFirst({ where: { externalProvider: provider, externalId }, select: { id: true, companyId: true } });
}

/** A voided invoice's copy to void too. */
/** Its copy in an accounting system, for Send again in Send with Xero (the xero Block). */
export async function externalOf(companyId: string, invoiceId: string) {
  return db.invoice.findFirst({ where: { id: invoiceId, companyId, deletedAt: null }, select: { id: true, externalId: true, externalProvider: true, sendWith: true } });
}

export async function voidedInvoice(companyId: string, invoiceId: string) {
  return db.invoice.findFirst({ where: { id: invoiceId, companyId, status: "VOID" }, select: { id: true, externalId: true, externalProvider: true } });
}
