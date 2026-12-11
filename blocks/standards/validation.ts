import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

const kind = z.enum(["CLAUSE", "TABLE", "FIGURE", "APPENDIX"]);

/** A book: mine or the business's. "AS/NZS 3000:2018" in the code box is split into code and version. */
export const bookSchema = z
  .object({
    owner: z.enum(["me", "business"]).default("me"),
    title: z.string().trim().max(200).default(""),
    code: z.string().trim().min(1, "Type the Standard's code, e.g. AS/NZS 3000").max(80),
    version: z.string().trim().max(30).default(""),
    amendments: z.array(z.object({ number: z.string().trim().min(1).max(20), year: z.string().trim().max(10).default(""), note: z.string().trim().max(300).default("") })).default([]),
    whereMyCopyIs: optionalText(200),
    /** An older edition this one replaces: it's marked Superseded by this book. */
    supersedesId: z.string().uuid().nullish(),
  })
  .strict();
export type BookInput = z.infer<typeof bookSchema>;

export const supersededSchema = z.object({ supersededById: z.string().uuid().nullable() }).strict();
export const shareSchema = z.object({ shared: z.boolean() }).strict();

/** A clause: typed as one line ("3.7.2 Protection against overload") or in parts. */
export const clauseSchema = z
  .object({
    typed: z.string().trim().max(300).optional(),
    kind: kind.optional(),
    number: z.string().trim().max(30).optional(),
    heading: z.string().trim().max(300).optional(),
    page: optionalText(20),
    changedIn: optionalText(40),
    /** Its page in the book's unlocked PDF (1 = the first). */
    pdfPage: z.number().int().min(1).max(100000).nullable().optional(),
  })
  .strict()
  .refine((value) => value.typed || value.number, "Type the clause number, e.g. 3.7.2");
export type ClauseInput = z.infer<typeof clauseSchema>;

export const noteSchema = z
  .object({
    scope: z.enum(["mine", "business"]).default("mine"),
    title: z.string().trim().min(1, "Give the Note a title").max(200),
    body: z.string().trim().max(20000).default(""),
  })
  .strict();
export type NoteInput = z.infer<typeof noteSchema>;

export const linkSchema = z.object({ clauseId: z.string().uuid() }).strict();

export const jobEditionSchema = z.object({ code: z.string().trim().min(1).max(80), bookId: z.string().uuid().nullable() }).strict();

export const pdfSchema = z.object({ fileId: z.string().uuid() }).strict();

/** The guessed clauses ticked to add. */
export const guessesSchema = z
  .object({
    clauses: z
      .array(
        z.object({
          kind,
          number: z.string().trim().min(1).max(30),
          heading: z.string().trim().max(300),
          pdfPage: z.number().int().min(1).nullable(),
          page: z.string().trim().max(20).nullable(),
        }),
      )
      .min(1, "Tick at least one clause"),
  })
  .strict();
