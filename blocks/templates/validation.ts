import { z } from "zod";
import { isFontValue, isGoodFamilyName } from "./fonts-rules";
import { toOptionalAddress } from "@grid/core";

const optionalText = (max: number) => z.string().trim().max(max).nullable().transform((value) => (value ? value : null));

export const themeSchema = z
  .object({
    logoFileId: z.string().uuid().nullable(),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour"),
    phone: optionalText(40),
    email: optionalText(200),
    /** In parts ({ street, suburb, state, postcode… }), or one line that's split up. Empty clears it. */
    address: z.union([z.string(), z.record(z.string(), z.unknown())]).nullable().transform(toOptionalAddress),
    website: optionalText(200),
    licenceLabel: optionalText(40),
    licenceNumber: optionalText(60),
    footerText: optionalText(500),
  })
  .strict();

export type ThemeInput = z.infer<typeof themeSchema>;

const docType = z.string().regex(/^[a-z][a-z0-9-]*\.[a-zA-Z0-9]+$/);
const name = z.string().trim().min(1, "Give it a name").max(120);

export const createTemplateSchema = z
  .object({ docType, name, starterKey: z.string().max(40).nullable().optional(), copyOf: z.string().uuid().nullable().optional() })
  .strict();

export const templateDetailsSchema = z
  .object({ name, description: z.string().trim().max(500).nullable().transform((value) => value || null), isDefault: z.literal(true) })
  .partial()
  .strict();

/** Content and settings are checked against the elements' own fields on the server (content.ts). */
export const templateContentSchema = z
  .object({ content: z.unknown(), settings: z.unknown().optional(), note: z.string().trim().max(200).nullable().optional() })
  .strict();

export const previewSchema = z
  .object({ docType, content: z.unknown(), settings: z.unknown().optional(), recordId: z.string().uuid().nullable().optional() })
  .strict();

/** A font a template can use: "sans", "folder:Trebuchet MS", "google:Roboto" (fonts-rules.ts). */
export const fontValueSchema = z.string().max(120).refine(isFontValue, "That isn't a font Grid knows");
/** Download a Google Font to the server, by its name. */
export const downloadFontSchema = z.object({ family: z.string().max(100).refine(isGoodFamilyName, "That isn't a Google Font's name") }).strict();

/** Send a test email to myself: the template as it is in the editor (docs/templates-block.md "Email templates"). */
export const testEmailSchema = z.object({ content: z.unknown(), settings: z.unknown().optional() }).strict();

// Signatures (docs/templates-block.md "Signatures").

/** Who uses a signature design: the whole list for it at once. */
export const signatureAssignmentsSchema = z
  .object({
    assignments: z.array(
      z.object({ target: z.enum(["everyone", "role", "department", "member"]), targetId: z.string().max(60).default(""), use: z.enum(["default", "allowed"]) }).strict(),
    ),
  })
  .strict();

/** A member's details on signatures. */
export const signatureDetailsSchema = z.object({ jobTitle: optionalText(120).optional(), mobile: optionalText(40).optional() }).strict();

export const signatureSettingsSchema = z.object({ membersEditDetails: z.boolean() }).strict();

/** Profile › My signature: the design I use (null = my Default). */
export const chooseSignatureSchema = z.object({ templateId: z.string().uuid().nullable() }).strict();

/** A drawn signature from the phone: a PNG as a data URL (checked again on the server). */
export const drawnSignatureSchema = z.object({ image: z.string().startsWith("data:image/png;base64,") }).strict();
