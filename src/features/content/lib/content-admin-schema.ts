import { z } from "zod";
import { menuPositionMax } from "@/features/site/lib/menu-pages";
import { bodyFormats, richTextLimits } from "@/features/rich-text/lib/rich-html-policy";

/**
 * Input contract of the content workspace: the server functions and the versioned HTTP API
 * (`/api/v1/content`) validate with these same schemas.
 */
export const kindSchema = z.enum(["news", "blog", "page"]);
export const bodyFormatSchema = z.enum(bodyFormats);
const pageFields = {
  visibility: z.enum(["PUBLIC", "INTERNAL"]).optional(),
  navigationLabel: z.string().trim().max(60).nullable().optional(),
  menuPlacement: z.enum(["NONE", "MAIN", "GROUP"]).optional(),
  menuPosition: z.number().int().min(0).max(menuPositionMax).optional(),
};
export const contentIdSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const localeSchema = z.enum(["zh", "en"]);
// Blog and news only; ignored for custom pages.
const postFields = {
  locale: localeSchema.optional(),
  summary: z.string().trim().max(400).nullable().optional(),
  categoryId: contentIdSchema.nullable().optional(),
  seriesId: contentIdSchema.nullable().optional(),
  seriesPosition: z.number().int().min(1).max(999).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  authors: z
    .array(
      z.strictObject({
        memberId: contentIdSchema.nullable(),
        externalName: z.string().trim().min(1).max(120).nullable(),
      }),
    )
    .max(30)
    .optional(),
  publicationIds: z.array(contentIdSchema).max(20).optional(),
};
export const contentFields = {
  ...pageFields,
  ...postFields,
  kind: kindSchema,
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(180),
  body: z.string().trim().min(1).max(richTextLimits.bodyChars),
  bodyFormat: bodyFormatSchema.default("PLAIN"),
};
export const contentTarget = {
  kind: kindSchema,
  id: contentIdSchema,
  version: z.number().int().min(1).max(2_147_483_646),
};
/** What an edit carries; a published item's draft revision stores the complete set. */
const editFields = {
  slug: contentFields.slug,
  title: contentFields.title,
  body: contentFields.body,
  bodyFormat: contentFields.bodyFormat,
  ...pageFields,
  ...postFields,
};
export const contentEditSchema = z.strictObject(editFields);
/**
 * What a deletion takes: `version` (default) one language version, as the editor deletes;
 * `article` every language version of a news item or blog post, as a list row deletes. A
 * custom page has one version either way.
 */
export const deletionScopeSchema = z.enum(["version", "article"]);
export const contentChangeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), ...contentFields }),
  // A draft is changed in place; a published item keeps its public version and the edit
  // becomes (or replaces) its draft revision.
  z.strictObject({ action: z.literal("update"), ...contentTarget, ...editFields }),
  z.strictObject({ action: z.literal("publish"), ...contentTarget }),
  // A published item's draft revision replaces the public version, or is dropped.
  z.strictObject({ action: z.literal("publish-update"), ...contentTarget }),
  z.strictObject({ action: z.literal("discard"), ...contentTarget }),
  // Starts a draft in the other language with the same slug and organisation.
  z.strictObject({ action: z.literal("translate"), ...contentTarget }),
  z.strictObject({ action: z.literal("unpublish"), ...contentTarget }),
  z.strictObject({
    action: z.literal("delete"),
    ...contentTarget,
    impactKey: z.string().regex(/^[a-f0-9]{64}$/),
    scope: deletionScopeSchema.optional(),
  }),
]);
export const contentReadSchema = z.strictObject({ kind: kindSchema, id: contentTarget.id });
/** A deletion's impact, for the scope the deletion will use. */
export const contentDeletionReadSchema = contentReadSchema.extend({
  scope: deletionScopeSchema.optional(),
});
export const contentListSchema = z.strictObject({
  kind: z.enum(["all", "news", "blog", "page"]).default("all"),
  status: z.enum(["all", "DRAFT", "PUBLISHED"]).default("all"),
  query: z.string().trim().max(100).default(""),
  // Items the caller authors; always applied for members. Custom pages have no authors.
  mine: z.boolean().default(false),
  cursor: z
    .strictObject({ kind: kindSchema, id: contentTarget.id, updatedAt: z.iso.datetime() })
    .nullable()
    .default(null),
});

export const contentPreviewSchema = z.strictObject({
  body: contentFields.body,
  bodyFormat: bodyFormatSchema,
});
