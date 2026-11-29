import { z } from "zod";

const optSecret = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((value) => (value ? value : undefined));

export const settingsSchema = z
  .object({
    clientId: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .transform((value) => (value ? value : null)),
    /** Only sent when it's being changed. */
    clientSecret: optSecret,
    /** Only sent when it's being changed; "" (null) takes it off. */
    webhookKey: z.string().trim().max(500).nullable().optional(),
    salesAccountCode: z.string().trim().min(1, "Which account do invoice lines go to?").max(20),
    /** Grid tax code id → Xero TaxType. */
    taxTypes: z.record(z.string().uuid(), z.string().trim().min(1).max(50)),
  })
  .strict();
export type SettingsInput = z.infer<typeof settingsSchema>;
