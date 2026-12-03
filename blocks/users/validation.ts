import { z } from "zod";
import { capitalWords } from "@grid/core";

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const updateProfileSchema = z
  .object({
    /** Capital first letters, like client names (decided Dec 2026). */
    name: z.string().trim().min(1).max(120).transform(capitalWords),
    phone: z.string().trim().max(30).nullable(),
    /** Put their own photo on business cards other businesses import. */
    sharePhotoOnCards: z.boolean(),
    settings: z.record(z.string(), z.unknown()),
  })
  .partial()
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
