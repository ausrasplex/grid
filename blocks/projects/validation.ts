import { z } from "zod";
import { formatAddress, toAddress } from "@grid/core";

/** An address in parts ({ street, suburb, state, postcode… }), or one line that's split up. */
const address = z
  .union([z.string(), z.record(z.string(), z.unknown())])
  .transform(toAddress)
  .refine((value) => formatAddress(value).length >= 3, "Give the address");

const cover = z.object({ buildingId: z.string().uuid(), levelId: z.string().uuid().nullable().optional() }).strict();

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    /** Who it's for (a Client of this company). */
    clientId: z.string().uuid().nullable().optional(),
    description: z.string().trim().max(5000).optional(),
    jobNumber: z.string().trim().max(40).optional(),
    /** Either an existing site… */
    siteId: z.string().uuid().optional(),
    /** …or an address (finds or makes a private site). */
    address: address.optional(),
    covers: z.array(cover).max(500).optional(),
    /** More numbers to find the job by, e.g. { label: "Quote", value: "Q-1001" }. */
    references: z.array(z.object({ label: z.string().trim().min(1).max(30), value: z.string().trim().min(1).max(60) }).strict()).max(5).optional(),
  })
  .strict()
  .refine((value) => !!value.siteId !== !!value.address, "Give an address or pick a site (not both)");

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    clientId: z.string().uuid().nullable(),
    /** How this job came in, when it's not the client's own; null: the client's. */
    leadSourceId: z.string().uuid().nullable(),
    description: z.string().trim().max(5000).nullable(),
    jobNumber: z.string().trim().min(1).max(40),
    listing: z.enum(["LISTED", "UNLISTED"]),
    covers: z.array(cover).min(1).max(500),
  })
  .partial()
  .strict();

export const statusSchema = z.object({ status: z.enum(["ACTIVE", "COMPLETED"]) }).strict();

export const areaSchema = z
  .object({ buildingId: z.string().uuid(), levelId: z.string().uuid().nullable() })
  .strict();

export type CoverInput = z.infer<typeof cover>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

/** Deleting a job: what the person typed to confirm (its job number, or name). */
export const deleteSchema = z.object({ confirm: z.string().max(300) }).strict();

/** Settings › Job numbers. */
export const jobNumberingSchema = z
  .object({
    /** In front of the number; empty for plain numbers. Ends in letters or a dash, not a digit, so the number can be read back. */
    prefix: z
      .string()
      .trim()
      .max(10)
      .refine((value) => !/\d$/.test(value), "Finish the prefix with a letter or a dash, not a number"),
    startAt: z.number().int().min(1).max(999_999_999),
  })
  .strict();
export type JobNumberingInput = z.infer<typeof jobNumberingSchema>;
