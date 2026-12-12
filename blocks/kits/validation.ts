import { z } from "zod";
import { readLineStandards } from "@grid/core";

const uuid = z.string().uuid();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));
/** Dollars, ex tax (the form sends numbers). */
const money = z.number().min(0).max(100_000_000);
const percent = z.number().min(0).max(10000);

export const kitLineSchema = z
  .object({
    kind: z.enum(["LABOUR", "MATERIAL", "OTHER"]),
    /** A material, or a named labour rate. Other lines have none. */
    priceItemId: uuid.nullable().default(null),
    /** A material line picked from Materials (Materials part 5). */
    materialId: uuid.nullable().default(null),
    /** Blank: the price list item's name. */
    description: z.string().trim().max(2000).default(""),
    /** How many for one of the Kit. */
    qty: z.number().min(0).max(1_000_000),
    unit: z.string().trim().min(1).max(20).default("each"),
    /** Other lines' price, or a labour line's custom rate, per unit. */
    sell: money.nullable().default(null),
    cost: money.nullable().default(null),
    customRate: z.boolean().default(false),
    markupPct: percent.nullable().default(null),
    optional: z.boolean().default(false),
    wholeUnits: z.boolean().default(false),
    /** Standards it's done to, with their details copied (docs/standards-block.md). */
    standards: z
      .array(z.unknown())
      .max(20)
      .optional()
      .transform((value) => readLineStandards(value ?? [])),
  })
  .strict()
  // Materials come from Materials (Materials part 5); labour from Labour & set prices, or a typed rate.
  .refine((line) => line.kind === "OTHER" || (line.kind === "MATERIAL" ? !!line.materialId : !!line.priceItemId || line.customRate), "Pick a material or labour rate for each line")
  .refine((line) => line.kind !== "OTHER" || line.description, "Say what each Other line is");

export const kitSchema = z
  .object({
    name: z.string().trim().min(1, "Give the Kit a name").max(200),
    description: optText(2000),
    category: optText(60),
    pricing: z.enum(["ADD_UP", "FIXED"]),
    /** Per one, ex tax. */
    fixedSell: money.nullable().default(null),
    markupPct: percent.nullable().default(null),
    display: z.enum(["LINE", "ITEMISED"]),
    lines: z.array(kitLineSchema).min(1, "Add at least one line").max(200),
  })
  .strict()
  .refine((kit) => kit.pricing === "ADD_UP" || kit.fixedSell != null, "Enter the fixed price");

export const settingsSchema = z
  .object({
    display: z.enum(["PER_KIT", "ALWAYS_LINE"]),
    marginTargetPct: z.number().min(0).max(100).nullable(),
  })
  .strict();

export const addToQuoteSchema = z
  .object({
    quoteId: uuid,
    /** How many of the Kit. */
    qty: z.number().gt(0, "How many?").max(100_000),
    /** The optional lines to include (the Kit's line ids). */
    optionalLineIds: z.array(uuid).max(200).default([]),
    /** Use this labour rate for every labour line: a named one, or a typed $/hr (ex or incl. tax as the quote is). */
    labour: z.union([z.object({ priceItemId: uuid }).strict(), z.object({ customRate: money }).strict()]).nullable().default(null),
    section: optText(100),
    /** One line or itemised on this quote; null: the Kit's. */
    display: z.enum(["LINE", "ITEMISED"]).nullable().default(null),
  })
  .strict();

export type KitInput = z.infer<typeof kitSchema>;
export type KitLineInput = z.infer<typeof kitLineSchema>;
export type KitSettingsInput = z.infer<typeof settingsSchema>;
export type AddToQuoteInput = z.infer<typeof addToQuoteSchema>;
