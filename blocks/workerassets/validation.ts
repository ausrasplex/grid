// What the Worker Assets screens send, checked on the server.
import { z } from "zod";
import { categoryIds } from "./categories";
import { TAG_COLOURS } from "./dates";

const uuid = z.string().uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date")
  .nullish()
  .transform((value) => value || null);

const requiredDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

/** A dollar amount typed any way ("$1,299", "1299.00"); blank for none. */
const money = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((value, context) => {
    if (value === null || value === undefined || value === "") return null;
    const amount = typeof value === "number" ? value : Number(value.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(amount) || amount < 0) {
      context.addIssue({ code: "custom", message: "Type the amount as a number, like 349.00" });
      return z.NEVER;
    }
    return Math.round(amount * 100) / 100;
  });

/** A web address, with https:// added when it's typed without. */
const link = z
  .string()
  .trim()
  .max(1000)
  .nullish()
  .transform((value) => (value ? (/^https?:\/\//i.test(value) ? value : `https://${value}`) : null));

export const assetSchema = z
  .object({
    name: z.string().trim().min(1, "Give it a name").max(200),
    category: z.enum(categoryIds).default("other"),
    make: optionalText(120),
    model: optionalText(120),
    serial: optionalText(120),
    productUrl: link,
    store: optionalText(120),
    purchasedOn: day,
    warrantyEndsOn: day,
    purchasePrice: money,
    replacementValue: money,
    /** The replacement value follows the cheapest tracked price. */
    replacementFromPrices: z.boolean().optional(),
    photoFileId: uuid.nullish().transform((value) => value ?? null),
    notes: optionalText(4000),
    /** Shows the Parts section; stays on while it has any. */
    partsEnabled: z.boolean().optional(),
    /** Shows the Service section (test & tag reminders). */
    serviceEnabled: z.boolean().optional(),
  })
  .strict();
export type AssetInput = z.infer<typeof assetSchema>;

export const partSchema = z
  .object({
    name: z.string().trim().min(1, "Give the part a name").max(120),
    make: optionalText(120),
    model: optionalText(120),
    serial: optionalText(120),
    warrantyEndsOn: day,
    photoFileId: uuid.nullish().transform((value) => value ?? null),
    notes: optionalText(2000),
  })
  .strict();
export type PartInput = z.infer<typeof partSchema>;

export const DOCUMENT_KINDS = ["MANUAL", "WARRANTY", "LINK", "RECEIPT", "CERTIFICATE", "PHOTO", "OTHER"] as const;

export const documentSchema = z
  .object({
    kind: z.enum(DOCUMENT_KINDS),
    title: z.string().trim().min(1, "Give it a name").max(200),
    fileId: uuid.nullish().transform((value) => value ?? null),
    url: link,
    partId: uuid.nullish().transform((value) => value ?? null),
  })
  .strict()
  .refine((input) => input.fileId || input.url, { message: "Add a file or a web address" });
export type DocumentInput = z.infer<typeof documentSchema>;

export const renameDocumentSchema = z.object({ title: z.string().trim().min(1, "Give it a name").max(200), kind: z.enum(DOCUMENT_KINDS) }).strict();

export const worksWithSchema = z.object({ otherId: uuid }).strict();

export const lendSchema = z
  .object({
    person: z.string().trim().min(1, "Who's got it?").max(120),
    lentOn: requiredDay,
    dueBack: day,
    notes: optionalText(1000),
  })
  .strict();
export type LendInput = z.infer<typeof lendSchema>;

export const returnSchema = z.object({ returnedOn: requiredDay }).strict();

export const routineSchema = z
  .object({
    name: z.string().trim().min(1, "Give it a name, like Test & tag").max(80),
    everyMonths: z.coerce.number().int().min(1).max(240).nullish(),
    mustPass: z.boolean().default(false),
    notes: optionalText(1000),
  })
  .strict();
export type RoutineInput = z.infer<typeof routineSchema>;

export const checkSchema = z
  .object({
    date: requiredDay,
    routineIds: z.array(uuid).max(20).default([]),
    title: z.string().trim().min(1, "Say what was done").max(120),
    result: z.enum(["PASS", "FAIL"]).default("PASS"),
    doneBy: optionalText(120),
    tagColour: z.enum(TAG_COLOURS).nullish().transform((value) => value ?? null),
    notes: optionalText(2000),
  })
  .strict();
export type CheckInput = z.infer<typeof checkSchema>;

export const priceSourceSchema = z
  .object({
    url: z
      .string()
      .trim()
      .min(1, "Paste the shop's page for it")
      .max(1000)
      .transform((value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`)),
    label: optionalText(80),
    selector: optionalText(300),
  })
  .strict();
export type PriceSourceInput = z.infer<typeof priceSourceSchema>;

export const duplicateSchema = z.object({ copies: z.coerce.number().int().min(1, "At least one copy").max(50, "Up to 50 at once") }).strict();

export const settingsSchema = z
  .object({
    showName: z.boolean(),
    contactPhone: optionalText(40),
    message: optionalText(300),
  })
  .strict();
export type SettingsInput = z.infer<typeof settingsSchema>;

export const stickerQuery = z.object({
  ids: z.string().min(1),
  layout: z.string().min(1).max(40).default("a4-21"),
  start: z.coerce.number().int().min(1).max(200).default(1),
});
