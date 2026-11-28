import { z } from "zod";

/** Category and series changes; shared by `changePostTaxonomy` and `POST /api/v1/taxonomy`. */
const idSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const slugSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

const categoryFields = {
  slug: slugSchema,
  nameZh: z.string().trim().min(1).max(40),
  nameEn: optionalText(60),
  position: z.number().int().min(0).max(999).default(0),
};
const seriesFields = {
  slug: slugSchema,
  titleZh: z.string().trim().min(1).max(80),
  titleEn: optionalText(120),
  descriptionZh: optionalText(400),
  descriptionEn: optionalText(600),
};
const expectedPosts = z.number().int().min(0).max(100_000);
export const taxonomyChangeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create-category"), ...categoryFields }),
  z.strictObject({ action: z.literal("update-category"), id: idSchema, ...categoryFields }),
  // expectedPosts is the count the editor reviewed; a different count is a conflict.
  z.strictObject({ action: z.literal("delete-category"), id: idSchema, expectedPosts }),
  z.strictObject({ action: z.literal("create-series"), ...seriesFields }),
  z.strictObject({ action: z.literal("update-series"), id: idSchema, ...seriesFields }),
  z.strictObject({ action: z.literal("delete-series"), id: idSchema, expectedPosts }),
]);
