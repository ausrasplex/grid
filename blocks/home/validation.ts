import { z } from "zod";

// What edit mode sends on Done. Which widgets, sizes and settings are
// allowed is checked against the widgets themselves (placementsToSave).
export const homeLayoutSchema = z
  .object({
    placements: z
      .array(
        z
          .object({
            id: z.string().max(100).nullish(),
            widgetKey: z.string().min(1).max(100),
            customTitle: z.string().max(200).nullish(),
            size: z.enum(["normal", "wide", "full"]),
            widgetSettings: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean(), z.null()])).default({}),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();

export type HomeLayoutInput = z.infer<typeof homeLayoutSchema>;

// The Owner's switch for one widget, and its business-wide settings.
export const widgetSwitchSchema = z
  .object({
    isEnabled: z.boolean().optional(),
    companyWidgetSettings: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean(), z.null()])).optional(),
  })
  .strict();

export type WidgetSwitchInput = z.infer<typeof widgetSwitchSchema>;
