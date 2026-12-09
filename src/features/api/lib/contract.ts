import { z } from "zod";
import {
  bodyFormatSchema,
  contentChangeSchema,
  deletionScopeSchema,
  contentPreviewSchema,
} from "@/features/content/lib/content-admin-schema";
import { taxonomyChangeSchema } from "@/features/content/lib/post-taxonomy-schema";
import {
  authorClaimSchema,
  authorLinkSchema,
  publicationBodySchema,
  publicationChangeSchema,
  publicationTarget,
  publicationType,
} from "@/features/publications/lib/publication-admin-schema";
import { publicationSorts } from "@/features/publications/lib/publication-list-params";
import { contentImageLimits } from "@/features/rich-text/lib/content-images";
import { ownChangeSchema } from "@/features/members/lib/profile-schema";
import { maxPhotoBytes } from "@/features/members/lib/photo-limits";
import { apiErrorCodes, type ApiErrorCode } from "./errors";

/**
 * The versioned website API contract (`/api/v1`): every operation, its inputs and its
 * response. The dispatcher (`features/api/server`) routes by this table and the OpenAPI
 * document is generated from it. Request bodies are the workspace's own input schemas with
 * the fields that come from the URL left out.
 */

export const removalSchema = z.object({
  kind: z.enum(["element", "attribute", "style", "link", "image"]),
  name: z.string(),
  path: z.string().optional(),
  /** Images only: not an upload of this site, or not one the caller may place here. */
  reason: z.enum(["external", "unavailable"]).optional(),
});

export const errorSchema = z.object({
  error: z.enum(apiErrorCodes),
  message: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  retryAfter: z.number().int().optional(),
});

const status = z.enum(["DRAFT", "PUBLISHED"]);
const locale = z.enum(["zh", "en"]);
const level = z.enum(["member", "editor", "admin"]);
const kind = z.enum(["news", "blog", "page"]);
const timestamp = z.string().meta({ format: "date-time" });
const viewer = z.object({ level, memberId: z.string() });
/** Opaque; pass back as `cursor` for the next page. */
const nextCursor = z.string().nullable();
const counts = z.record(z.string(), z.number().int());
const deletionImpact = z.object({
  title: z.string(),
  version: z.number().int(),
  counts,
  impactKey: z.string(),
});
const versioned = z.object({ id: z.string(), version: z.number().int() });

export const contentListResponse = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      title: z.string(),
      status,
      version: z.number().int(),
      updatedAt: timestamp,
      locale: locale.nullable(),
      kind,
      /** Published with changes that are not public yet (a draft revision). */
      revision: z.boolean(),
      languages: z.array(
        z.object({ id: z.string(), locale, title: z.string(), status, revision: z.boolean() }),
      ),
    }),
  ),
  viewer,
  nextCursor,
});

export const contentItemResponse = z.object({
  id: z.string(),
  kind,
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  bodyFormat: bodyFormatSchema,
  status,
  version: z.number().int(),
  visibility: z.enum(["PUBLIC", "INTERNAL"]),
  navigationLabel: z.string().nullable(),
  menuPlacement: z.enum(["NONE", "MAIN", "GROUP"]),
  menuPosition: z.number().int(),
  locale: locale.nullable(),
  summary: z.string().nullable(),
  categoryId: z.string().nullable(),
  seriesId: z.string().nullable(),
  seriesPosition: z.number().int().nullable(),
  tags: z.array(z.string()),
  authors: z.array(
    z.object({
      memberId: z.string().nullable(),
      externalName: z.string().nullable(),
      displayName: z.string(),
    }),
  ),
  publicationIds: z.array(z.string()),
  published: z
    .object({ slug: z.string(), title: z.string(), locale: locale.nullable() })
    .nullable()
    .meta({
      description:
        "What visitors read now (null for a draft). The fields above are the editable version: the draft revision when `revision` is set.",
    }),
  revision: z.object({ updatedAt: timestamp, editor: z.string() }).nullable().meta({
    description:
      "Unpublished changes of a published item. publish-update makes them public; discard drops them.",
  }),
  translations: z.array(z.object({ id: z.string(), locale, status })),
  history: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      version: z.number().int(),
      actor: z.string(),
      createdAt: timestamp,
    }),
  ),
});

export const contentChangeResponse = z.object({ kind, id: z.string(), version: z.number().int() });

export const contentPreviewResponse = z.object({
  html: z.string().nullable(),
  text: z.string().nullable(),
});

export const postOptionsResponse = z.object({
  categories: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      nameZh: z.string(),
      nameEn: z.string().nullable(),
      position: z.number().int(),
      posts: z.number().int(),
    }),
  ),
  series: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      titleZh: z.string(),
      titleEn: z.string().nullable(),
      descriptionZh: z.string().nullable(),
      descriptionEn: z.string().nullable(),
      posts: z.number().int(),
    }),
  ),
  members: z.array(z.object({ id: z.string(), displayName: z.string() })),
  publications: z.array(
    z.object({ id: z.string(), title: z.string(), year: z.number().int(), type: publicationType }),
  ),
});

export const publicationListResponse = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      title: z.string(),
      venue: z.string(),
      year: z.number().int(),
      type: publicationType,
      doi: z.string().nullable(),
      progress: z.string().nullable(),
      status,
      showcased: z.boolean(),
      version: z.number().int(),
      updatedAt: timestamp,
      authors: z.array(
        z.object({ memberId: z.string().nullable(), name: z.string(), hasPhoto: z.boolean() }),
      ),
    }),
  ),
  viewer,
  nextCursor,
});

export const publicationItemResponse = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  venue: z.string(),
  year: z.number().int(),
  type: publicationType,
  doi: z.string().nullable(),
  summary: z.string().nullable(),
  body: z.string().nullable(),
  progress: z.string().nullable(),
  projectUrl: z.string().nullable(),
  fullTextUrl: z.string().nullable(),
  codeUrl: z.string().nullable(),
  volume: z.string().nullable(),
  issue: z.string().nullable(),
  pages: z.string().nullable(),
  showcased: z.boolean(),
  titleEn: z.string().nullable(),
  summaryEn: z.string().nullable(),
  bodyEn: z.string().nullable(),
  progressEn: z.string().nullable(),
  doiVerified: z.boolean(),
  status,
  version: z.number().int(),
  authors: z.array(
    z.object({
      memberId: z.string().nullable(),
      externalName: z.string().nullable(),
      displayName: z.string(),
    }),
  ),
  history: z.array(
    z.object({
      action: z.string(),
      version: z.number().int(),
      actorMemberId: z.string(),
      createdAt: timestamp,
    }),
  ),
});

const crossrefPaper = z.object({
  doi: z.string(),
  title: z.string(),
  venue: z.string(),
  year: z.number().int(),
  type: z.enum(["JOURNAL_ARTICLE", "CONFERENCE_PAPER"]).nullable(),
  authors: z.array(z.string()),
});
export const doiLookupResponse = z.union([
  z.object({ paper: crossrefPaper }),
  z.object({ papers: z.array(crossrefPaper) }),
]);

const styleRule = z.object({
  pattern: z.string().optional(),
  flags: z.string().optional(),
  values: z.array(z.string()).optional(),
  notes: z.string(),
});
export const richTextSchemaResponse = z.object({
  version: z.string(),
  formats: z.array(bodyFormatSchema),
  tags: z.record(z.string(), z.object({ attributes: z.array(z.string()), notes: z.string() })),
  globalAttributes: z.array(z.string()),
  styleProperties: z.record(z.string(), styleRule),
  link: z.object({
    protocols: z.array(z.string()),
    relative: z.boolean(),
    fragment: z.boolean(),
    notes: z.string(),
  }),
  inputTypes: z.array(z.string()),
  images: z.object({
    srcPattern: z.string(),
    upload: z.object({
      path: z.string(),
      field: z.string(),
      maxBytes: z.number().int(),
      maxEdge: z.number().int(),
      formats: z.array(z.string()),
    }),
    altChars: z.number().int(),
    altRequiredToPublish: z.boolean(),
    notes: z.record(z.string(), z.string()),
  }),
  limits: z.object({ bodyChars: z.number().int(), plainChars: z.number().int() }),
  tiptap: z.object({ nodes: z.array(z.string()), marks: z.array(z.string()) }),
});

export const richTextValidateResponse = z.object({
  ok: z.boolean(),
  sanitized: z.string(),
  removed: z.array(removalSchema),
});

export const mediaUploadBody = z.object({
  file: z.string().meta({
    format: "binary",
    description: `One JPEG, PNG, WebP, GIF, HEIC or AVIF image of at most ${contentImageLimits.maxBytes} bytes.`,
  }),
});
export const mediaUploadResponse = z.object({
  id: z.string(),
  /** Root-relative; use it verbatim as <img src>. */
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});

const photoKind = z.enum(["avatar", "portrait"]);
const storedPhoto = z
  .object({
    /** Root-relative; changes whenever the photo does. */
    url: z.string(),
    updatedAt: timestamp,
  })
  .nullable();
export const ownProfileResponse = z.object({
  id: z.string(),
  slug: z.string(),
  /** The public page (`/zh/members/<slug>`), or null while the profile is not listed. */
  url: z.string().nullable(),
  /** Whether the profile is in the public directory; administrators decide. */
  isListed: z.boolean(),
  version: z.number().int(),
  displayName: z.string(),
  title: z.string().nullable(),
  displayNameEn: z.string().nullable(),
  titleEn: z.string().nullable(),
  publicEmail: z.string().nullable(),
  secondaryEmail: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  office: z.string().nullable(),
  officeEn: z.string().nullable(),
  researchInterests: z.string().nullable(),
  researchInterestsEn: z.string().nullable(),
  /** Stored rich text; an old plain-text biography is returned as paragraphs. */
  bioHtml: z.string().nullable(),
  bioHtmlEn: z.string().nullable(),
  photos: z.object({ avatar: storedPhoto, portrait: storedPhoto }),
  /** Read-only: follows the authors set on each publication and blog post. */
  works: z.object({
    publications: z.array(
      z.object({ id: z.string(), title: z.string(), year: z.number().int(), venue: z.string() }),
    ),
    posts: z.array(
      z.object({
        id: z.string(),
        slug: z.string(),
        title: z.string(),
        locale: z.enum(["ZH", "EN"]),
        publishedAt: timestamp.nullable(),
      }),
    ),
  }),
});
/** The derived plain-text `bio` is the website's own; API callers write `bioHtml`. */
export const ownProfileUpdate = ownChangeSchema.omit({ bio: true });
export const photoUploadBody = z.object({
  file: z.string().meta({
    format: "binary",
    description: `One JPEG, PNG, WebP, GIF or HEIC image of at most ${maxPhotoBytes} bytes.`,
  }),
  crop: z.string().optional().meta({
    description:
      'JSON {"x","y","width","height"}: the area to keep, as fractions (0–1) of the image after EXIF rotation. Omitted: the largest centred area at the kind\'s aspect ratio (avatar 1:1, portrait 3:4).',
  }),
});

// Query strings: every value arrives as text.
const flag = z.enum(["true", "false"]);
const cursor = z.string().min(1).max(1024);
export const contentListQuery = z.strictObject({
  kind: z.enum(["all", "news", "blog", "page"]).optional(),
  status: z.enum(["all", "DRAFT", "PUBLISHED"]).optional(),
  query: z.string().max(100).optional(),
  mine: flag.optional(),
  cursor: cursor.optional(),
});
export const publicationListQuery = z.strictObject({
  query: z.string().max(100).optional(),
  status: z.enum(["all", "DRAFT", "PUBLISHED"]).optional(),
  type: publicationType.or(z.literal("all")).optional(),
  showcase: z.enum(["all", "yes", "no"]).optional(),
  mine: flag.optional(),
  sort: z.enum(publicationSorts).optional(),
  cursor: cursor.optional(),
});
export const doiQuery = z.strictObject({
  doi: z.string().max(255).optional(),
  title: z.string().max(300).optional(),
});

const kindParam = z.enum(["news", "blog", "page"]);
const idParam = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

type Variant = z.ZodObject;
function variant(union: { options: readonly Variant[] }, action: string): Variant {
  const found = union.options.find((option) => {
    const literal = option.shape.action;
    return literal instanceof z.ZodLiteral && literal.value === action;
  });
  if (!found) throw new Error(`Unknown action ${action}`);
  return found;
}
/** A change variant's body: without `action` and the fields the URL supplies. */
function body(union: { options: readonly Variant[] }, action: string, fromUrl: string[]) {
  const dropped = new Set(["action", ...fromUrl]);
  return z.strictObject(
    Object.fromEntries(
      Object.entries(variant(union, action).shape).filter(([key]) => !dropped.has(key)),
    ),
  );
}

const contentVersion = body(contentChangeSchema, "publish", ["kind", "id"]);
const publicationVersion = z.strictObject({ version: publicationTarget.version });

export type Operation = {
  method: "get" | "post" | "patch";
  /** OpenAPI-style template relative to `/api/v1`. */
  path: string;
  summary: string;
  /** false: public, no Authorization needed. */
  auth: boolean;
  /** Per-subject quota bucket. */
  quota?: "write" | "doi";
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  /**
   * The body is multipart/form-data carrying one file (field `file`) and only the named text
   * `fields`, not JSON. `contentImage`: counts toward the content-image upload limits.
   */
  upload?: { maxBytes: number; fields?: readonly string[]; contentImage?: boolean };
  status?: 200 | 201;
  response: z.ZodType;
  /** OpenAPI component names (`#/components/schemas/<name>`) for code generators. */
  responseName: string;
  bodyName?: string;
  /** Error codes worth documenting beyond the common ones. */
  errors?: ApiErrorCode[];
};

const contentParams = z.strictObject({ kind: kindParam, id: idParam });
const publicationParams = z.strictObject({ id: idParam });
const photoParams = z.strictObject({ kind: photoKind });

export const operations = {
  listContent: {
    method: "get",
    path: "/content",
    summary: "List news, blog posts and custom pages the caller may edit.",
    auth: true,
    query: contentListQuery,
    response: contentListResponse,
    responseName: "ContentListPage",
  },
  createContent: {
    method: "post",
    path: "/content",
    summary: "Create a draft. Rich bodies are rejected when sanitising would remove anything.",
    auth: true,
    quota: "write",
    body: body(contentChangeSchema, "create", []),
    status: 201,
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentCreate",
    errors: ["duplicate_slug", "content_rejected"],
  },
  previewContent: {
    method: "post",
    path: "/content/preview",
    summary: "Render a body as it would be stored, without saving.",
    auth: true,
    quota: "write",
    body: contentPreviewSchema,
    response: contentPreviewResponse,
    responseName: "ContentPreviewResult",
    bodyName: "ContentPreview",
    errors: ["content_rejected"],
  },
  readContent: {
    method: "get",
    path: "/content/{kind}/{id}",
    summary: "Read one item with its history. Items the caller may not edit read as missing.",
    auth: true,
    params: contentParams,
    response: contentItemResponse,
    responseName: "ContentItem",
  },
  updateContent: {
    method: "patch",
    path: "/content/{kind}/{id}",
    summary:
      "Save changes (requires the current version). A draft changes in place; a published item keeps its public version and the changes become its draft revision until publish-update.",
    auth: true,
    quota: "write",
    params: contentParams,
    body: body(contentChangeSchema, "update", ["kind", "id"]),
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentUpdate",
    errors: ["conflict", "duplicate_slug", "author_required", "content_rejected"],
  },
  publishContent: {
    method: "post",
    path: "/content/{kind}/{id}/publish",
    summary:
      "Publish a draft (a published item's changes use publish-update). Refused with alt_required (details.images) while any image lacks alt text.",
    auth: true,
    quota: "write",
    params: contentParams,
    body: contentVersion,
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentVersion",
    errors: ["conflict", "alt_required"],
  },
  publishContentUpdate: {
    method: "post",
    path: "/content/{kind}/{id}/publish-update",
    summary:
      "Replace a published item's public version with its draft revision in one step. A new slug keeps the old address redirecting. Refused with alt_required (details.images) while any image lacks alt text.",
    auth: true,
    quota: "write",
    params: contentParams,
    body: contentVersion,
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentVersion",
    errors: ["conflict", "duplicate_slug", "author_required", "alt_required"],
  },
  discardContentChanges: {
    method: "post",
    path: "/content/{kind}/{id}/discard",
    summary: "Drop a published item's draft revision; the public version is unchanged.",
    auth: true,
    quota: "write",
    params: contentParams,
    body: contentVersion,
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentVersion",
    errors: ["conflict"],
  },
  unpublishContent: {
    method: "post",
    path: "/content/{kind}/{id}/unpublish",
    summary: "Return a published item to draft. Its unpublished changes, if any, become the draft.",
    auth: true,
    quota: "write",
    params: contentParams,
    body: contentVersion,
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentVersion",
    errors: ["conflict", "duplicate_slug", "author_required"],
  },
  translateContent: {
    method: "post",
    path: "/content/{kind}/{id}/translate",
    summary: "Start a draft in the other language (news and blog only).",
    auth: true,
    quota: "write",
    params: contentParams,
    body: contentVersion,
    status: 201,
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentVersion",
    errors: ["conflict", "translation_exists"],
  },
  readContentDeletion: {
    method: "get",
    path: "/content/{kind}/{id}/deletion",
    summary:
      "What deleting would remove or change, and the impactKey that confirms it. scope=article covers every language version of a news item or blog post (counts.languages).",
    auth: true,
    params: contentParams,
    query: z.strictObject({ scope: deletionScopeSchema.optional() }),
    response: deletionImpact,
    responseName: "ContentDeletion",
  },
  deleteContent: {
    method: "post",
    path: "/content/{kind}/{id}/delete",
    summary:
      "Delete, confirming the reviewed impact. scope=article deletes every language version together; the default deletes this version only.",
    auth: true,
    quota: "write",
    params: contentParams,
    body: body(contentChangeSchema, "delete", ["kind", "id"]),
    response: contentChangeResponse,
    responseName: "ContentChange",
    bodyName: "ContentDelete",
    errors: ["conflict"],
  },
  readPostOptions: {
    method: "get",
    path: "/post-options",
    summary: "Categories, series, members and publications a post can refer to.",
    auth: true,
    response: postOptionsResponse,
    responseName: "PostOptions",
  },
  changeTaxonomy: {
    method: "post",
    path: "/taxonomy",
    summary: "Create, update or delete a category or series (editors).",
    auth: true,
    quota: "write",
    body: taxonomyChangeSchema,
    response: z.object({ id: z.string() }),
    responseName: "TaxonomyChangeResult",
    bodyName: "TaxonomyChange",
    errors: ["duplicate_slug", "conflict"],
  },
  listPublications: {
    method: "get",
    path: "/publications",
    summary: "List research outputs the caller may edit.",
    auth: true,
    query: publicationListQuery,
    response: publicationListResponse,
    responseName: "PublicationListPage",
  },
  createPublication: {
    method: "post",
    path: "/publications",
    summary:
      "Create a draft output. Rich bodies are rejected when sanitising would remove anything.",
    auth: true,
    quota: "write",
    body: body(publicationChangeSchema, "create", []),
    status: 201,
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationCreate",
    errors: ["duplicate_doi", "content_rejected"],
  },
  listPublicationMembers: {
    method: "get",
    path: "/publications/members",
    summary: "Members an author entry can link to.",
    auth: true,
    response: z.object({ members: z.array(z.object({ id: z.string(), displayName: z.string() })) }),
    responseName: "PublicationMembers",
  },
  previewPublication: {
    method: "post",
    path: "/publications/preview",
    summary: "Render an output body as it would be stored, without saving.",
    auth: true,
    quota: "write",
    body: z.strictObject({ body: publicationBodySchema }),
    response: z.object({ html: z.string() }),
    responseName: "PublicationPreviewResult",
    bodyName: "PublicationPreview",
    errors: ["content_rejected"],
  },
  lookupDoi: {
    method: "get",
    path: "/publications/doi",
    summary: "Crossref metadata for a DOI (`doi`), or candidate papers for a title (`title`).",
    auth: true,
    quota: "doi",
    query: doiQuery,
    response: doiLookupResponse,
    responseName: "DoiLookup",
    errors: ["not_found", "unsupported"],
  },
  readPublication: {
    method: "get",
    path: "/publications/{id}",
    summary: "Read one output with its history. Outputs the caller may not edit read as missing.",
    auth: true,
    params: publicationParams,
    response: publicationItemResponse,
    responseName: "Publication",
  },
  updatePublication: {
    method: "patch",
    path: "/publications/{id}",
    summary: "Save a draft output (requires its current version).",
    auth: true,
    quota: "write",
    params: publicationParams,
    body: body(publicationChangeSchema, "update", ["id"]),
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationUpdate",
    errors: ["conflict", "duplicate_doi", "duplicate_slug", "author_required", "content_rejected"],
  },
  publishPublication: {
    method: "post",
    path: "/publications/{id}/publish",
    summary:
      "Publish a draft output. Refused with alt_required (details.images) while any image in body or bodyEn lacks alt text.",
    auth: true,
    quota: "write",
    params: publicationParams,
    body: publicationVersion,
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationVersion",
    errors: ["conflict", "alt_required"],
  },
  unpublishPublication: {
    method: "post",
    path: "/publications/{id}/unpublish",
    summary: "Return a published output to draft.",
    auth: true,
    quota: "write",
    params: publicationParams,
    body: publicationVersion,
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationVersion",
    errors: ["conflict"],
  },
  showcasePublication: {
    method: "post",
    path: "/publications/{id}/showcase",
    summary: "Add to or remove from the lab's selection (editors).",
    auth: true,
    quota: "write",
    params: publicationParams,
    body: body(publicationChangeSchema, "showcase", ["id"]),
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationShowcase",
    errors: ["conflict"],
  },
  readPublicationDeletion: {
    method: "get",
    path: "/publications/{id}/deletion",
    summary: "What deleting would remove or change, and the impactKey that confirms it.",
    auth: true,
    params: publicationParams,
    response: deletionImpact,
    responseName: "PublicationDeletion",
  },
  deletePublication: {
    method: "post",
    path: "/publications/{id}/delete",
    summary:
      "Delete, confirming the reviewed impact. scope=article deletes every language version together; the default deletes this version only.",
    auth: true,
    quota: "write",
    params: publicationParams,
    body: body(publicationChangeSchema, "delete", ["id"]),
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationDelete",
    errors: ["conflict"],
  },
  linkPublicationAuthor: {
    method: "post",
    path: "/publications/{id}/author-links",
    summary:
      "Link one byline entry to a member, or unlink it; allowed while published. A member's own link request is a pending claim for an editor or linked author to approve; it links nothing yet.",
    auth: true,
    quota: "write",
    params: publicationParams,
    body: z.discriminatedUnion("action", [
      body(authorLinkSchema, "link", ["id"]).extend({ action: z.literal("link") }),
      body(authorLinkSchema, "unlink", ["id"]).extend({ action: z.literal("unlink") }),
    ]),
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationAuthorLink",
    errors: ["conflict", "not_found"],
  },
  changePublicationAuthorClaim: {
    method: "post",
    path: "/publications/{id}/author-claims",
    summary:
      "Claim a byline entry as yourself (request), withdraw your claim (cancel), or, as an editor or a linked author, approve or decline someone's claim. Approving links the entry; nothing is linked by a request.",
    auth: true,
    quota: "write",
    params: publicationParams,
    body: z.discriminatedUnion("action", [
      body(authorClaimSchema, "request", ["id"]).extend({ action: z.literal("request") }),
      body(authorClaimSchema, "cancel", ["id"]).extend({ action: z.literal("cancel") }),
      body(authorClaimSchema, "approve", ["id"]).extend({ action: z.literal("approve") }),
      body(authorClaimSchema, "decline", ["id"]).extend({ action: z.literal("decline") }),
    ]),
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationAuthorClaim",
    errors: ["conflict", "not_found"],
  },
  confirmPublicationDoi: {
    method: "post",
    path: "/publications/{id}/doi-confirm",
    summary: "Mark the output's DOI as verified against Crossref.",
    auth: true,
    quota: "doi",
    params: publicationParams,
    body: publicationVersion,
    response: versioned,
    responseName: "PublicationChange",
    bodyName: "PublicationVersion",
    errors: ["conflict", "not_found"],
  },
  uploadMedia: {
    method: "post",
    path: "/media",
    summary:
      "Upload an image for a rich-text body. It is re-encoded as WebP without metadata and stays private to the uploader until a saved body uses it; unused uploads are deleted after 24 hours.",
    auth: true,
    quota: "write",
    body: mediaUploadBody,
    upload: { maxBytes: contentImageLimits.maxBytes, contentImage: true },
    status: 201,
    response: mediaUploadResponse,
    responseName: "MediaUpload",
    bodyName: "MediaUploadForm",
    errors: ["unsupported_media_type", "payload_too_large", "rate_limited"],
  },
  readProfile: {
    method: "get",
    path: "/profile",
    summary: "Read your own public profile, its photos and the works listed on it.",
    auth: true,
    response: ownProfileResponse,
    responseName: "OwnProfile",
  },
  updateProfile: {
    method: "patch",
    path: "/profile",
    summary:
      "Save fields of your own public profile (requires its current version); omitted fields stay as they are, null clears one. The page is public at once, so every biography image needs alt text (alt_required, details.images).",
    auth: true,
    quota: "write",
    body: ownProfileUpdate,
    response: z.object({ id: z.string(), version: z.number().int() }),
    responseName: "OwnProfileChange",
    bodyName: "OwnProfileUpdate",
    errors: ["conflict", "content_rejected", "alt_required"],
  },
  setProfilePhoto: {
    method: "post",
    path: "/profile/photos/{kind}",
    summary:
      "Set your avatar (square, 512 px) or portrait (3:4, 900×1200). The crop is applied, the image re-encoded as WebP without metadata.",
    auth: true,
    quota: "write",
    params: photoParams,
    body: photoUploadBody,
    upload: { maxBytes: maxPhotoBytes, fields: ["crop"] },
    response: z.object({ kind: photoKind, updatedAt: timestamp, url: z.string() }),
    responseName: "ProfilePhoto",
    bodyName: "ProfilePhotoForm",
    errors: ["unsupported_media_type", "payload_too_large"],
  },
  removeProfilePhoto: {
    method: "post",
    path: "/profile/photos/{kind}/remove",
    summary: "Remove your avatar or portrait.",
    auth: true,
    quota: "write",
    params: photoParams,
    body: z.strictObject({}),
    response: z.object({ kind: photoKind }),
    responseName: "ProfilePhotoRemoval",
    bodyName: "ProfilePhotoRemove",
  },
  richTextSchema: {
    method: "get",
    path: "/rich-text/schema",
    summary: "The stored rich-text allowlist, generated from the sanitiser's own rules.",
    auth: false,
    response: richTextSchemaResponse,
    responseName: "RichTextSchema",
  },
  validateRichText: {
    method: "post",
    path: "/rich-text/validate",
    summary: "Sanitise a body and list everything that would be removed.",
    auth: true,
    quota: "write",
    body: contentPreviewSchema,
    response: richTextValidateResponse,
    responseName: "RichTextValidationResult",
    bodyName: "RichTextValidation",
  },
  openapi: {
    method: "get",
    path: "/openapi.json",
    summary: "This document.",
    auth: false,
    response: z.record(z.string(), z.unknown()),
    responseName: "OpenApiDocument",
  },
} satisfies Record<string, Operation>;

export type OperationId = keyof typeof operations;
