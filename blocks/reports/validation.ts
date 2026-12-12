import { z } from "zod";

/** The theme colours a Severity tag can have (never raw colours). */
export const SEVERITY_COLOURS = ["RED", "AMBER", "YELLOW", "BLUE", "GREEN", "GREY"] as const;
export type SeverityColour = (typeof SEVERITY_COLOURS)[number];

export const titleSchema = z
  .object({
    name: z.string().trim().min(1, "Give it a name").max(80).optional(),
    hidden: z.boolean().optional(),
  })
  .strict();
export type TitleInput = z.infer<typeof titleSchema>;

export const severitySchema = z
  .object({
    name: z.string().trim().min(1, "Give it a name").max(40).optional(),
    colour: z.enum(SEVERITY_COLOURS).optional(),
    hidden: z.boolean().optional(),
  })
  .strict();
export type SeverityInput = z.infer<typeof severitySchema>;

/** "AS/NZS 3000:2018" typed in one box is split into code and version. */
export const standardSchema = z
  .object({
    title: z.string().trim().max(120).optional(),
    code: z.string().trim().min(1, "Give it a code, e.g. AS/NZS 3000").max(60).optional(),
    version: z.string().trim().max(20).optional(),
    hidden: z.boolean().optional(),
  })
  .strict();
export type StandardInput = z.infer<typeof standardSchema>;

export const orderSchema = z.object({ ids: z.array(z.string().uuid()).min(1) }).strict();

export const settingsSchema = z.object({ addToChecklist: z.boolean() }).strict();
export type ReportSettingsInput = z.infer<typeof settingsSchema>;

// ---- Reports and items (build step 2) ----

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const dayText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

export const newReportSchema = z
  .object({
    title: z.string().trim().min(1, "Give the report a title").max(160),
    reportDate: dayText.optional(),
  })
  .strict();
export type NewReportInput = z.infer<typeof newReportSchema>;

export const reportSchema = z
  .object({
    title: z.string().trim().min(1, "Give the report a title").max(160).optional(),
    reportDate: dayText.optional(),
  })
  .strict();
export type ReportInput = z.infer<typeof reportSchema>;

export const itemSchema = z
  .object({
    title: z.string().trim().min(1, "Give the item a title").max(160).optional(),
    titleId: z.string().uuid().nullish(),
    severityId: z.string().uuid().nullish(),
    buildingId: z.string().uuid().nullish(),
    levelId: z.string().uuid().nullish(),
    room: optionalText(80).optional(),
    notes: optionalText(20000).optional(),
    showPlanSpot: z.boolean().optional(),
    /** The job photos on the item, in order (replaces the list). */
    photoIds: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type ItemInput = z.infer<typeof itemSchema>;

/** A Standards reference: from a saved book (standardId), or typed. */
export const standardRefSchema = z
  .object({
    standardId: z.string().uuid().nullish(),
    code: z.string().trim().max(60).optional(),
    version: optionalText(20).optional(),
    bookTitle: optionalText(120).optional(),
    clause: optionalText(40).optional(),
    clauseHeading: optionalText(200).optional(),
    note: optionalText(500).optional(),
    /** Picked from a Standards library Block: which Block and its id for the clause (docs/standards-block.md). */
    sourceBlockId: optionalText(40).optional(),
    sourceReference: optionalText(80).optional(),
  })
  .strict()
  .refine((value) => value.standardId || value.code, "Pick a Standard or type its code");
export type StandardRefInput = z.infer<typeof standardRefSchema>;

export const standardRefListSchema = z.object({ standards: z.array(standardRefSchema) }).strict();

/** Quote from a report: which items, which are optional extras, and the severity in each line or not. */
export const makeQuoteSchema = z
  .object({
    itemIds: z.array(z.string().uuid()).min(1, "Pick at least one item for the quote"),
    optionalIds: z.array(z.string().uuid()).default([]),
    withSeverity: z.boolean().default(false),
  })
  .strict();
export type MakeQuoteInput = z.infer<typeof makeQuoteSchema>;

/** The report's Sections, in order (replaces the list). A section needs a title or some words. */
export const sectionListSchema = z
  .object({
    sections: z.array(
      z
        .object({
          title: z.string().trim().max(160),
          body: z.string().trim().max(50000),
        })
        .strict(),
    ),
  })
  .strict();
export type SectionInput = z.infer<typeof sectionListSchema>["sections"][number];

/** Send: email it, or mark it sent for you to send yourself. */
export const sendSchema = z
  .object({
    how: z.enum(["email", "manual"]),
    to: z.string().trim().email("That email address doesn't look right").optional(),
    message: z.string().trim().max(5000).optional(),
    /** A signature design picked just for this one (docs/templates-block.md "Signatures"). */
    signatureDesignId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const emailAgainSchema = z
  .object({
    to: z.string().trim().email("That email address doesn't look right"),
    message: z.string().trim().max(5000).optional(),
    /** A signature design picked just for this one (docs/templates-block.md "Signatures"). */
    signatureDesignId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const licenceSchema = z.object({ licenceId: z.string().uuid().nullable() }).strict();
export const templateSchema = z.object({ templateId: z.string().uuid().nullable() }).strict();
