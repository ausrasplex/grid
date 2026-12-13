import { z } from "zod";
import { readLineStandards, titleCase, toOptionalAddress } from "@grid/core";
import { SWIPE_ACTIONS } from "./swipe";

const uuid = z.string().uuid();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));
/** An address in parts ({ street, suburb, state, postcode… }), or one line that's split up. Empty clears it. */
const optAddress = z.union([z.string(), z.record(z.string(), z.unknown())]).nullable().optional().transform(toOptionalAddress);
/** Dollars as a number with up to 2 decimals (the form sends numbers). */
const money = z.number().min(-1_000_000_000).max(1_000_000_000);

export const taxSettingsSchema = z
  .object({
    taxName: z.string().trim().min(1).max(30),
    pricesIncludeTax: z.boolean(),
    registrationLabel: z.string().trim().max(30),
    currency: z.string().trim().length(3).toUpperCase(),
    locale: z.string().trim().min(2).max(20),
    rounding: z.enum(["LINE", "TOTAL"]),
    documentTitle: z.string().trim().min(1).max(40),
    defaultTaxCodeId: uuid.nullable(),
    quotePrefix: z.string().trim().max(10),
    validityDays: z.number().int().min(1).max(365),
    defaultTerms: optText(10000),
    onlineAccept: z.boolean(),
    signDrawn: z.boolean(),
    signTyped: z.boolean(),
  })
  .strict()
  .refine((value) => !value.onlineAccept || value.signDrawn || value.signTyped, "Allow drawing or typing a signature (or both)");

export const taxCodeSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    label: z.string().trim().min(1).max(20),
    /** Percent, e.g. 10 */
    ratePct: z.number().min(0).max(100),
    active: z.boolean().default(true),
  })
  .strict();

export const priceItemSchema = z
  .object({
    /** A labour rate, or a set price ("Supply and install a GPO $165"). Materials come from Materials (docs/materials-block.md §8). */
    kind: z.enum(["LABOUR", "SET"]),
    name: z.string().trim().max(200).default(""),
    unit: z.string().trim().min(1).max(20),
    cost: money.nullable(),
    sell: money,
    taxCodeId: uuid.nullable(),
    supplier: optText(100),
    supplierCode: optText(100),
    favourite: z.boolean().default(false),
  })
  .strict();


export const createQuoteSchema = z
  .object({
    title: z.string().trim().min(1).max(200).transform(titleCase),
    clientId: uuid.nullable().optional(),
    siteAddress: optAddress,
    projectId: uuid.nullable().optional(),
    /** Started from a floor: the site, building and level (the job goes there). */
    siteId: uuid.nullable().optional(),
    buildingId: uuid.nullable().optional(),
    levelId: uuid.nullable().optional(),
  })
  .strict();

/** A quote made outside Grid, uploaded as a PDF. */
export const uploadQuoteSchema = z
  .object({
    fileId: uuid,
    title: z.string().trim().min(1, "Say what the quote is for").max(200).transform(titleCase),
    /** The number on the PDF; blank takes the next one (Q-1005). */
    number: optText(40),
    clientId: uuid.nullable().optional(),
    /** The total on the PDF, including tax, in dollars. */
    total: z.number().min(0).max(100_000_000).nullable().optional(),
    siteAddress: optAddress,
    /** When it was sent (YYYY-MM-DD); today if left out. */
    sentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    /** Waiting for an answer, or already accepted. */
    status: z.enum(["SENT", "ACCEPTED"]).default("SENT"),
    /** Attached to an existing job. */
    projectId: uuid.nullable().optional(),
    /** At an existing site (and building and floor): the job goes there when it's accepted. */
    siteId: uuid.nullable().optional(),
    buildingId: uuid.nullable().optional(),
    levelId: uuid.nullable().optional(),
  })
  .strict();

export const lineSchema = z
  .object({
    section: optText(100),
    priceItemId: uuid.nullable().optional(),
    /** Picked from Materials (Materials part 5): priced at its cost plus a markup. */
    materialId: uuid.nullable().optional(),
    /** Labour, material or (null) other. Material lines get the materials markup. */
    kind: z.enum(["LABOUR", "MATERIAL"]).nullable().default(null),
    description: z.string().trim().min(1).max(2000),
    qty: z.number().min(-1_000_000).max(1_000_000),
    unit: z.string().trim().min(1).max(20),
    cost: money.nullable().optional(),
    sell: money,
    taxCodeId: uuid.nullable(),
    optional: z.boolean().default(false),
    /** From the take-off (phase 4c): "<icon key>#<number>". */
    takeoffKey: z.string().max(100).nullable().optional(),
    /** The line's own markup % and where it came from (needs quotes.costs.view; ignored otherwise). */
    markupPct: z.number().min(0).max(10000).nullable().optional(),
    markupFrom: z.enum(["LINE", "KIT"]).nullable().optional(),
    /** A labour line with a typed-in rate. */
    customRate: z.boolean().optional(),
    /** Standards it's done to, with their details copied (docs/standards-block.md). Tidied by readLineStandards. */
    standards: z
      .array(z.unknown())
      .max(20)
      .optional()
      .transform((value) => readLineStandards(value ?? [])),
    /** Part of a Kit (docs/kits-block.md). */
    kitGroup: z.string().max(60).nullable().optional(),
    kitId: uuid.nullable().optional(),
    kitName: z.string().trim().max(200).nullable().optional(),
    kitDetail: z.string().trim().max(2000).nullable().optional(),
    kitQty: z.number().min(0).max(1_000_000).nullable().optional(),
    kitDisplay: z.enum(["LINE", "ITEMISED"]).nullable().optional(),
    kitFixed: z.boolean().optional(),
  })
  .strict();

export const updateQuoteSchema = z
  .object({
    title: z.string().trim().min(1).max(200).transform(titleCase),
    clientId: uuid.nullable(),
    siteAddress: optAddress,
    clientView: z.enum(["ITEMISED", "SECTIONS", "LUMP"]),
    pricesIncludeTax: z.boolean(),
    validUntil: z.coerce.date(),
    intro: optText(10000),
    terms: optText(20000),
    /** The document template; null = the client's preferred, then the default. */
    templateId: uuid.nullable(),
    /** Also make it this client's template from now on. */
    templateForClient: z.boolean(),
    /** The T&C file: the template's, one picked here (termsDocId) or none. */
    termsChoice: z.enum(["TEMPLATE", "CHOSEN", "NONE"]),
    termsDocId: uuid.nullable(),
    /** On the end of the PDF or separate; null = the template's. */
    termsPlacement: z.enum(["END", "SEPARATE"]).nullable(),
    internalNotes: optText(10000),
    /** Materials markup: on or off, and the % (kept when switched off). Needs quotes.costs.view. */
    materialsMarkup: z.boolean(),
    materialsMarkupPct: z.number().min(0).max(10000).nullable(),
    lines: z.array(lineSchema).max(500),
  })
  .partial()
  .strict();

export const sendSchema = z
  .object({
    /** "email": Grid emails it. "manual": you send the PDF yourself. */
    how: z.enum(["email", "manual"]),
    to: z.string().trim().email("Check the email address").optional(),
    message: z.string().trim().max(5000).optional(),
    /** A signature design picked just for this one (docs/templates-block.md "Signatures"). */
    signatureDesignId: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((value) => value.how === "manual" || !!value.to, "Who should it go to?");

export const acceptSchema = z
  .object({
    note: z.string().trim().max(2000).optional(),
    /** Make a job from it (needs a site address). */
    createJob: z.boolean().default(true),
  })
  .strict();

export const declineSchema = z.object({ reason: z.string().trim().max(2000).optional() }).strict();

/** Void an accepted quote, and optionally redo it as a new draft. */
export const voidSchema = z
  .object({
    reason: z.string().trim().max(2000).nullish().transform((reason) => reason || null),
    redo: z.boolean().default(false),
  })
  .strict();

export type TaxSettingsInput = z.infer<typeof taxSettingsSchema>;
export type TaxCodeInput = z.infer<typeof taxCodeSchema>;
export type PriceItemInput = z.infer<typeof priceItemSchema>;
export type CreateQuoteInput = z.infer<typeof createQuoteSchema>;
export type UploadQuoteInput = z.infer<typeof uploadQuoteSchema>;
export type UpdateQuoteInput = z.infer<typeof updateQuoteSchema>;
export type LineInputData = z.infer<typeof lineSchema>;
export type SendInput = z.infer<typeof sendSchema>;

/** The customer signing on the link (public). */
export const publicSignSchema = z
  .object({
    signerName: z.string().trim().min(2, "Enter your full name").max(120),
    signerTitle: optText(80),
    signerCompany: optText(120),
    method: z.enum(["DRAWN", "TYPED"]),
    /** data:image/png;base64,… */
    signature: z.string().startsWith("data:image/png;base64,").max(550_000),
    chosen: z.array(z.number().int().min(0).max(1000)).max(200).default([]),
    agreeElectronic: z.literal(true, "Tick to agree to sign electronically"),
    agreeQuote: z.literal(true, "Tick to accept the quote and its terms"),
  })
  .strict();
export const publicCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") }).strict();
export const publicDeclineSchema = z.object({ reason: z.string().trim().max(2000).optional() }).strict();

/** Settings › You › Quote screen: what swiping a quote line does, for one person. */
export const userSettingsSchema = z
  .object({
    swipeLeft: z.enum(SWIPE_ACTIONS),
    swipeRight: z.enum(SWIPE_ACTIONS),
  })
  .strict();
export type UserSettingsInput = z.infer<typeof userSettingsSchema>;

/** Settings › Terms & conditions. */
export const termsCreateSchema = z.object({ name: z.string().trim().min(1, "Give them a name").max(120), fileId: uuid }).strict();
export const termsVersionSchema = z.object({ fileId: uuid }).strict();
export const termsUpdateSchema = z.object({ name: z.string().trim().min(1).max(120), archived: z.boolean() }).partial().strict();

/** A new Variation: its title (else "Variation to <the main quote's title>"). */
export const variationSchema = z.object({ title: z.string().trim().max(200).nullish() }).strict();
