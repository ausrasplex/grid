import { z } from "zod";
import { TICKET_TYPES } from "./types";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date")
  .nullable()
  .optional()
  .transform((value) => value || null);
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => value || null);

export const ticketSchema = z
  .object({
    type: z.enum(TICKET_TYPES.map((type) => type.id) as [string, ...string[]]),
    name: z.string().trim().max(120).default(""),
    number: text(80),
    issuer: text(120),
    issuedOn: date,
    expiresOn: date,
    frontFileId: z.string().uuid().nullable().optional(),
    backFileId: z.string().uuid().nullable().optional(),
    notes: text(2000),
  })
  .strict()
  .refine((value) => value.type !== "other" || value.name, { message: "Say what the ticket is", path: ["name"] });

export type TicketInput = z.infer<typeof ticketSchema>;

/** How long a new Wallet link works: one of the presets, or until the end of a chosen day. */
export const SHARE_DAYS = [1, 7, 30] as const;

export const shareSchema = z
  .object({
    name: z.string().trim().min(1, "Say who it's for").max(120),
    credentialIds: z.array(z.string().uuid()).min(1, "Pick at least one ticket or licence"),
    allowDownload: z.boolean().default(false),
    days: z
      .number()
      .int()
      .refine((value) => (SHARE_DAYS as readonly number[]).includes(value), "Pick how long it works")
      .nullable()
      .optional(),
    endsOn: date,
  })
  .strict()
  .refine((value) => !!value.days !== !!value.endsOn, { message: "Pick how long it works", path: ["days"] });

export type ShareInput = z.infer<typeof shareSchema>;
