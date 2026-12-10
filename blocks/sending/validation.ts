import { z } from "zod";

/** Settings › Business email › Save. password: a new one, "" to clear, or left out to keep. */
export const businessEmailSchema = z
  .object({
    enabled: z.boolean(),
    host: z.string().trim().max(255),
    port: z.number().int().min(1).max(65535),
    security: z.enum(["ssl", "starttls", "none"]),
    username: z.string().trim().max(255),
    password: z.string().max(500).optional(),
    fromName: z.string().trim().max(100),
    fromAddress: z.union([z.literal(""), z.string().trim().email("Check the From address")]),
  })
  .strict()
  .refine((value) => !value.enabled || (value.host && value.fromAddress), "To send from your own email, fill in the server and the From address");

export type BusinessEmailInput = z.infer<typeof businessEmailSchema>;

export const testEmailSchema = z.object({ to: z.string().trim().email("Check the address to send the test to") }).strict();

/** Settings › Business email › Email tracking: the privacy switch. */
export const emailTrackingSchema = z.object({ on: z.boolean() }).strict();

/** Settings › Business email › Web address: what the Owner typed (tidied and checked by checkHostname()). */
export const businessAddressSchema = z.object({ hostname: z.string().max(300) }).strict();
