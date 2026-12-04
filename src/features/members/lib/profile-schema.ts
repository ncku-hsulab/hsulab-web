import { z } from "zod";

/** Profile field rules shared by the workspace editors, the server and `/api/v1/profile`. */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null));

export const contactFields = {
  bioHtml: z.string().max(80_000).nullable().optional(),
  publicEmail: z.string().trim().email().max(254).nullable().optional(),
  secondaryEmail: z.string().trim().email().max(254).nullable().optional(),
  websiteUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          /^https?:$/.test(url.protocol) &&
          !url.username &&
          !url.password &&
          !Array.from(value).some(
            (character) => character.charCodeAt(0) <= 32 || character === "\\",
          )
        );
      } catch {
        return false;
      }
    })
    .nullable()
    .optional(),
  researchInterests: z.string().trim().max(2000).nullable().optional(),
  office: z.string().trim().max(200).nullable().optional(),
  // English versions; empty means "show the Chinese value".
  displayNameEn: optionalText(180),
  titleEn: optionalText(160),
  bioHtmlEn: z.string().max(80_000).nullable().optional(),
  researchInterestsEn: optionalText(2000),
  officeEn: optionalText(200),
};

export const fields = {
  displayName: z.string().trim().min(1).max(180),
  title: z.string().trim().max(160).nullable(),
  bio: z.string().trim().max(4_000).nullable(),
  isListed: z.boolean(),
  ...contactFields,
};
/** A member's own profile: omitted fields stay as they are, null clears one. */
export const ownChangeSchema = z.strictObject({
  version: z.number().int().min(1),
  displayName: fields.displayName.optional(),
  title: fields.title.optional(),
  bio: fields.bio.optional(),
  ...contactFields,
});
