import { z } from "zod";
import { richTextLimits } from "@/features/rich-text/lib/rich-html-policy";
import {
  defaultPublicationSort,
  publicationSorts,
} from "@/features/publications/lib/publication-list-params";

/**
 * Input contract of the research-output workspace: the server functions and the versioned
 * HTTP API (`/api/v1/publications`) validate with these same schemas.
 */
export const publicationType = z.enum([
  "JOURNAL_ARTICLE",
  "CONFERENCE_PAPER",
  "RESEARCH",
  "RESEARCH_UPDATE",
  "PROJECT",
]);
const paperTypes = ["JOURNAL_ARTICLE", "CONFERENCE_PAPER"];
const projectUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => {
    const url = URL.parse(value);
    return (
      url !== null && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
    );
  });
export const publicationBodySchema = z
  .string()
  .trim()
  .max(richTextLimits.bodyChars)
  .nullable()
  .default(null);

export const publicationIdSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const authorSchema = z
  .strictObject({
    memberId: publicationIdSchema.nullable(),
    externalName: z.string().trim().min(1).max(180).nullable(),
  })
  .refine((author) => Boolean(author.memberId) !== Boolean(author.externalName));
export const doiSchema = z
  .string()
  .trim()
  .max(255)
  .regex(/^10\.\d{4,9}\/\S+$/i)
  .transform((value) => value.toLowerCase());
/** Volume, issue or page range as printed: "65", "5", "4434–4454", "e77868". */
const bibliographic = z
  .string()
  .trim()
  .max(40)
  // En and em dashes are escaped so the pattern reads the same in every build (OpenAPI drift check).
  .regex(/^[0-9A-Za-z\s.,:\u2013\u2014-]*$/)
  .nullable()
  .default(null);
export const publicationFields = {
  title: z.string().trim().min(1).max(300),
  venue: z.string().trim().max(300),
  year: z.number().int().min(1800).max(2100),
  type: publicationType,
  doi: doiSchema.nullable(),
  authors: z.array(authorSchema).max(100),
  summary: z.string().trim().max(2000).nullable().default(null),
  body: publicationBodySchema,
  progress: z
    .string()
    .trim()
    .max(200)
    // Reject HTML and control characters in this plain-text property.
    // eslint-disable-next-line no-control-regex
    .regex(/^[^<>\u0000-\u001f\u007f]*$/)
    .nullable()
    .default(null),
  projectUrl: projectUrl.nullable().default(null),
  fullTextUrl: projectUrl.nullable().default(null),
  codeUrl: projectUrl.nullable().default(null),
  volume: bibliographic,
  issue: bibliographic,
  pages: bibliographic,
  // Optional English versions; the original is shown when empty.
  titleEn: z.string().trim().max(300).nullable().default(null),
  summaryEn: z.string().trim().max(2000).nullable().default(null),
  bodyEn: publicationBodySchema,
  progressEn: z
    .string()
    .trim()
    .max(200)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^<>\u0000-\u001f\u007f]*$/)
    .nullable()
    .default(null),
};
export const publicationTarget = {
  id: publicationIdSchema,
  version: z.number().int().min(1).max(2_147_483_646),
};
export const publicationChangeSchema = z
  .discriminatedUnion("action", [
    z.strictObject({ action: z.literal("create"), ...publicationFields }),
    z.strictObject({
      action: z.literal("update"),
      ...publicationTarget,
      ...publicationFields,
      // The public address; editors only, checked by changeSlug.
      slug: z.string().trim().toLowerCase().max(80).optional(),
    }),
    z.strictObject({ action: z.literal("publish"), ...publicationTarget }),
    z.strictObject({ action: z.literal("unpublish"), ...publicationTarget }),
    // Whether a published output joins the lab's selection; independent of publishing.
    z.strictObject({ action: z.literal("showcase"), ...publicationTarget, showcased: z.boolean() }),
    z.strictObject({
      action: z.literal("delete"),
      ...publicationTarget,
      impactKey: z.string().regex(/^[a-f0-9]{64}$/),
    }),
  ])
  .refine(
    (change) =>
      !(change.action === "create" || change.action === "update") ||
      !paperTypes.includes(change.type) ||
      Boolean(change.venue && change.authors.length),
  );
export const publicationListSchema = z.strictObject({
  query: z.string().trim().max(100).default(""),
  status: z.enum(["all", "DRAFT", "PUBLISHED"]).default("all"),
  type: publicationType.or(z.literal("all")).default("all"),
  showcase: z.enum(["all", "yes", "no"]).default("all"),
  // Outputs the caller authors; always applied for members.
  mine: z.boolean().default(false),
  sort: z.enum(publicationSorts).default(defaultPublicationSort),
  // The last row's sort keys; every sort pages by its own keyset (see publicationAfter).
  cursor: z
    .strictObject({
      id: publicationIdSchema,
      updatedAt: z.iso.datetime(),
      year: z.number().int().min(1800).max(2100),
      title: z.string().max(300),
    })
    .nullable()
    .default(null),
});

export const paperSearchSchema = z.strictObject({ title: z.string().trim().min(4).max(300) });

/** Links or unlinks one existing byline entry (see publication-author-link.functions). */
const linkTarget = {
  id: publicationIdSchema,
  version: z.number().int().min(1).max(2_147_483_646),
  /** The entry's place in the byline (1-based), as the editor lists it. */
  position: z.number().int().min(1).max(100),
};
export const authorLinkSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("link"), ...linkTarget, memberId: publicationIdSchema }),
  z.strictObject({ action: z.literal("unlink"), ...linkTarget }),
]);
/**
 * Author claims (see publication-author-link.functions): `request` and `cancel` are the
 * claimant's; `approve` and `decline` are an approver's, about one claimant's request.
 */
export const authorClaimSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("request"), ...linkTarget }),
  z.strictObject({
    action: z.literal("cancel"),
    id: publicationIdSchema,
    position: linkTarget.position,
  }),
  z.strictObject({
    action: z.literal("approve"),
    ...linkTarget,
    memberId: publicationIdSchema,
  }),
  z.strictObject({
    action: z.literal("decline"),
    id: publicationIdSchema,
    position: linkTarget.position,
    memberId: publicationIdSchema,
  }),
]);
