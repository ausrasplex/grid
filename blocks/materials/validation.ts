import { z } from "zod";
import { capitalWords } from "@grid/core";
import { TRADE_IDS } from "./trades";
import { cleanLink, cleanSwatch } from "./words";

const uuid = z.string().uuid();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

export const materialSchema = z
  .object({
    name: z.string().trim().min(1).max(300),
    itemType: optText(80),
    brandId: uuid.nullable().default(null),
    /** The family's name: an existing one is used, a new one is made. Blank for none. */
    family: optText(200),
    model: optText(120),
    finish: optText(200),
    size: optText(120),
    link: optText(2000).transform(cleanLink),
    trade: z.enum(TRADE_IDS as [string, ...string[]]),
    photoFileId: uuid.nullable().default(null),
    swatch: optText(9).transform(cleanSwatch),
    notes: optText(2000),
    categoryId: uuid.nullable().default(null),
    unit: z.string().trim().min(1).max(20).default("each"),
    /** What one unit costs, ex tax. Left out: unchanged (and ignored for people who can't see costs). */
    cost: z.number().min(0).max(1e9).nullable().optional(),
    barcode: optText(40),
  })
  .strict();

/** A category: its name, and the category it sits under (two deep at most). */
export const categorySchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    parentId: uuid.nullable().default(null),
  })
  .strict();

/** A supplier: its name and your account number with them. */
export const supplierSchema = z
  .object({
    name: z.string().trim().min(1).max(80).transform(capitalWords),
    account: optText(60),
  })
  .strict();

/** The supplier a material's cost comes from (one it has a price from), or none. */
export const buyFromSchema = z.object({ supplierId: uuid.nullable() }).strict();

// Capital first letters, like client and business names ("clipsal" → "Clipsal", "HPM" kept).
export const brandSchema = z.object({ name: z.string().trim().min(1).max(60).transform(capitalWords) }).strict();

/** A web address, with https:// added when it's typed without ("makita.com.au/support"). */
const link = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((value) => (value ? (/^https?:\/\//i.test(value) ? value : `https://${value}`) : null));

/** The maker's support details (Docket's brand card), shown on every asset of the brand. */
export const brandSupportSchema = z
  .object({
    website: link,
    supportUrl: link,
    supportPhone: optText(40),
    supportEmail: optText(200),
    notes: optText(2000),
  })
  .strict();

/** Settings › Brands: the name and the maker's details in one form. */
export const brandDetailsSchema = brandSupportSchema.extend(brandSchema.shape).strict();

export const listQuery = z.object({
  q: z.string().optional(),
  /** Comma-separated material ids (the take-off's linked materials). */
  ids: z
    .string()
    .max(20000)
    .transform((value) => value.split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id)))
    .optional(),
  trade: z.string().optional(),
  /// A brand's id, or "none" for materials without one.
  brand: z.union([uuid, z.literal("none")]).optional(),
  family: uuid.optional(),
  /// A category's id (its subcategories too), or "none".
  category: z.union([uuid, z.literal("none")]).optional(),
  /// A supplier's id: only materials on their price list, and the search
  /// also looks at their own description and code.
  supplier: uuid.optional(),
  /// "1": the name starts with the search, rather than having its words anywhere.
  starts: z
    .union([z.literal("1"), z.literal("0"), z.boolean()])
    .optional()
    .transform((value) => value === "1" || value === true),
  /// "first": the person's Favourites first (pickers), never cut off by the
  /// list's limit. "only": just their Favourites (the Materials list's chip).
  favourites: z.enum(["first", "only"]).optional(),
});

/** What a bulk change does to one field: leave it, set an existing one, make a new one, or clear it. */
const bulkField = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("keep") }).strict(),
  z.object({ mode: z.literal("set"), id: uuid }).strict(),
  z.object({ mode: z.literal("new"), name: z.string().trim().min(1).max(80), parentId: uuid.nullable().default(null) }).strict(),
  z.object({ mode: z.literal("clear") }).strict(),
]);

/**
 * Change the brand and/or category of many materials at once: the ones
 * ticked (ids), or every one matching the list's filters.
 */
export const bulkSchema = z
  .object({
    ids: z.array(uuid).min(1).optional(),
    filter: listQuery.optional(),
    brand: bulkField,
    category: bulkField,
  })
  .strict()
  .refine((input) => !!input.ids !== !!input.filter, "Send either the ticked materials or the filters");

export const sameQuery = z.object({
  name: z.string(),
  brandId: uuid.optional(),
  model: z.string().optional(),
  finish: z.string().optional(),
  /// The material being changed, so it doesn't match itself.
  not: uuid.optional(),
});

export type MaterialInput = z.infer<typeof materialSchema>;
export type BrandInput = z.infer<typeof brandSchema>;
export type BrandSupportInput = z.infer<typeof brandSupportSchema>;
export type BrandDetailsInput = z.infer<typeof brandDetailsSchema>;
export type BulkInput = z.infer<typeof bulkSchema>;
export type CategoryInput = z.infer<typeof categorySchema>;
export type SupplierInput = z.infer<typeof supplierSchema>;
export type ListQuery = Partial<z.infer<typeof listQuery>>;
export type SameQuery = z.infer<typeof sameQuery>;

/** A markup %: 0 or more (selling at cost is a choice), empty for "not set here". */
const markupPercent = z.number().min(0).max(10000).nullable();

/** Settings › Materials › Markups (docs/materials-block.md §8). */
export const markupSettingsSchema = z.object({
  businessPct: markupPercent,
  /** The places in the business's order; Line is always put first. */
  order: z.array(z.string()).max(20),
  categories: z.array(z.object({ id: z.string(), markupPct: markupPercent })).max(5000).default([]),
});
export type MarkupSettingsInput = z.infer<typeof markupSettingsSchema>;
