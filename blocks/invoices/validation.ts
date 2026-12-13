import { z } from "zod";
import { readLineStandards } from "@grid/core";
import { titleCase } from "@grid/core";

const uuid = z.string().uuid();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));
/** Dollars as a number with up to 2 decimals (the form sends numbers). */
const money = z.number().min(-1_000_000_000).max(1_000_000_000);
/** "2026-11-30". */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

export const SEND_WITH = ["GRID", "XERO", "GRID_COPY_XERO"] as const;

export const settingsSchema = z
  .object({
    prefix: z.string().trim().max(12),
    nextNumber: z.number().int().min(1).max(99_999_999),
    dueDays: z.number().int().min(0).max(365),
    draftOnComplete: z.boolean(),
    documentTitle: z.string().trim().min(1).max(40),
    paymentDetails: optText(2000),
    footerNote: optText(500),
    sendWith: z.enum(SEND_WITH),
    receiptOnPaid: z.boolean(),
    receiptTitle: z.string().trim().min(1).max(40),
    receiptMessage: optText(2000),
    // Attachments (docs/invoices-block.md §3d). Left out keeps what's set.
    removePhotoLocation: z.boolean().optional(),
    /** Days the files link keeps working once paid in full; null: always. */
    filesLinkDaysAfterPaid: z.number().int().min(1).max(3650).nullable().optional(),
  })
  .strict();
export type SettingsInput = z.infer<typeof settingsSchema>;

export const lineSchema = z
  .object({
    section: optText(120),
    description: z.string().trim().min(1, "Every line needs a description").max(2000),
    qty: z.number().min(-1_000_000).max(1_000_000),
    unit: z.string().trim().min(1).max(20).default("each"),
    unitPrice: money,
    taxCodeId: uuid.nullable(),
    /** Picked from Materials (Materials part 5). Its cost and markup are worked out and kept on the server. */
    materialId: uuid.nullable().optional(),
    /** Standards it's done to, with their details copied (docs/standards-block.md). */
    standards: z
      .array(z.unknown())
      .max(20)
      .optional()
      .transform((value) => readLineStandards(value ?? [])),
  })
  .strict();
export type LineInput = z.infer<typeof lineSchema>;

/** Materials to add as lines (Materials part 5): priced for this invoice's job and client. */
export const materialLinesSchema = z.object({ materialIds: z.array(uuid).min(1).max(200) }).strict();
export type MaterialLinesInput = z.infer<typeof materialLinesSchema>;

export const updateSchema = z
  .object({
    /** "What's it for?" in title case like quote titles (decided Dec 2026). */
    title: z.string().trim().min(1).max(200).transform(titleCase),
    clientId: uuid.nullable(),
    pricesIncludeTax: z.boolean(),
    dueDate: day.nullable(),
    notes: optText(5000),
    internalNotes: optText(5000),
    lines: z.array(lineSchema).max(1000),
  })
  .strict();
export type UpdateInput = z.infer<typeof updateSchema>;

export const createSchema = z.object({ projectId: uuid, fromQuotes: z.boolean().default(true) }).strict();

export const approveSchema = z
  .object({
    how: z.enum(["email", "manual"]),
    to: z.string().trim().email("That email address doesn't look right").optional(),
    message: optText(5000),
    /** A signature design picked just for this one (docs/templates-block.md "Signatures"). */
    signatureDesignId: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((value) => value.how !== "email" || !!value.to, { message: "Who should it go to?", path: ["to"] });
export type ApproveInput = z.infer<typeof approveSchema>;

export const paymentSchema = z
  .object({
    amount: money.refine((value) => value > 0, "How much was paid?"),
    paidOn: day,
    method: optText(60),
    reference: optText(120),
  })
  .strict();
export type PaymentInput = z.infer<typeof paymentSchema>;

/** Send receipt: to someone else than where the invoice went, if given. */
export const receiptSchema = z.object({ to: z.string().trim().email("That email address doesn't look right").optional() }).strict();

/** Send again: where to (Send with Grid and the copy mode), and the email's message. */
export const sendAgainSchema = z
  .object({
    to: z.string().trim().email("That email address doesn't look right").optional(),
    message: optText(5000),
    signatureDesignId: z.string().uuid().nullable().optional(),
  })
  .strict();
export type SendAgainInput = z.infer<typeof sendAgainSchema>;

/** A draft's attachments, in order (docs/invoices-block.md §3d). */
export const attachmentsSchema = z
  .object({
    items: z
      .array(z.object({ blockId: z.string().regex(/^[a-z][a-z0-9]{0,39}$/), itemId: z.string().min(1).max(200) }).strict())
      .max(500, "That's a lot of attachments: 500 at most"),
  })
  .strict();
export type AttachmentsInput = z.infer<typeof attachmentsSchema>;

/** The files link's page: which address to send the code to (its place in the list shown). */
export const sendCodeSchema = z.object({ to: z.number().int().min(0).max(50) }).strict();
export const checkCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "The code is 6 numbers"), remember: z.boolean().default(true) }).strict();

export const voidSchema = z.object({ reason: optText(500), redo: z.boolean().default(false) }).strict();

export type ListTabInput = "drafts" | "waiting" | "unpaid" | "overdue" | "paid" | "all";
