import type { z } from "zod";
import { requireMember, type Identity } from "@/features/auth/server/permissions.server";
import {
  applyContentChange,
  contentFailure,
  listAdminContent,
  readAdminContent,
  readDraftDeletion,
  renderContentPreview,
} from "@/features/content/server/content-admin.functions";
import {
  applyTaxonomyChange,
  readPostOptions,
  taxonomyFailure,
} from "@/features/content/server/post-taxonomy.functions";
import {
  contentChangeSchema,
  contentPreviewSchema,
} from "@/features/content/lib/content-admin-schema";
import { taxonomyChangeSchema } from "@/features/content/lib/post-taxonomy-schema";
import {
  applyPublicationChange,
  listAdminPublications,
  listPublicationMembers,
  lookupPublicationDoi,
  publicationFailure,
  readAdminPublication,
  readPublicationDeletion,
  renderPublicationPreview,
  searchPublicationDoi,
  verifyPublicationDoi,
} from "@/features/publications/server/publication-admin.functions";
import {
  changeAuthorClaim,
  linkPublicationAuthor,
} from "@/features/publications/server/publication-author-link.functions";
import {
  authorClaimSchema,
  authorLinkSchema,
  doiSchema,
  paperSearchSchema,
  publicationChangeSchema,
  publicationTarget,
} from "@/features/publications/lib/publication-admin-schema";
import { inspectRichHtml } from "@/features/rich-text/server/rich-content.server";
import {
  contentImageFailure,
  placeableImages,
  storeContentImage,
  type ImageSubject,
} from "@/features/rich-text/server/content-images.server";
import { websiteDb } from "@/server/db.server";
import {
  applyOwnProfileChange,
  readOwnProfile,
} from "@/features/members/server/member-admin.functions";
import {
  failure as memberFailure,
  linkedMember,
} from "@/features/members/server/member-guard.server";
import {
  cropSchema,
  memberPhotoFailure,
  removeStoredMemberPhoto,
  storeMemberPhoto,
} from "@/features/members/server/member-photo.functions";
import { memberPagePath, memberPhotoPath, plainBioHtml } from "@/features/members/lib/member-links";
import { richTextSchema } from "@/features/rich-text/server/rich-text-schema.server";
import { richTextLimits } from "@/features/rich-text/lib/rich-html-policy";
import { operations, type OperationId } from "@/features/api/lib/contract";
import { workspaceErrors, type ApiErrorCode } from "@/features/api/lib/errors";
import { openApiDocument } from "@/features/api/lib/openapi";
import { ApiError, parsed } from "./http.server";

type Operations = typeof operations;
type Shape<T, K extends string> =
  T extends Record<K, infer S extends z.ZodType> ? z.output<S> : Record<string, never>;
export type HandlerInput<K extends OperationId> = {
  identity: Identity;
  params: Shape<Operations[K], "params">;
  query: Shape<Operations[K], "query">;
  /** The JSON body, validated by the handler against the workspace's own schema. */
  body: unknown;
};
export type Handlers = {
  [K in OperationId]: (input: HandlerInput<K>) => Promise<z.input<Operations[K]["response"]>>;
};

/** Runs a workspace operation, turning its error codes into API errors. */
async function run<T>(failure: (error: unknown) => string, task: () => Promise<T> | T) {
  try {
    return await task();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const code = workspaceErrors[failure(error)] ?? "unavailable";
    // Publishing with images that lack alt text names them (1-based position in the body).
    const missingAlt =
      error && typeof error === "object" && "missingAlt" in error ? error.missingAlt : undefined;
    if (code === "alt_required" && Array.isArray(missingAlt))
      throw new ApiError(code, {
        message: "Every image needs alt text before publishing.",
        details: { images: missingAlt },
      });
    throw new ApiError(code);
  }
}

const apiActor = (identity: Identity) =>
  requireMember(
    identity,
    (code) => new ApiError(code === "FORBIDDEN" ? "forbidden" : "unavailable"),
  );

/** Images the caller may place in `subject`, so the strict check accepts exactly those. */
const placeable = (identity: Identity, subject: ImageSubject | null, bodies: (string | null)[]) =>
  placeableImages(websiteDb(), apiActor(identity), subject, bodies);

/** The body object with the URL's fields added; a body may not restate them. */
function withUrl(body: unknown, fromUrl: Record<string, unknown>) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError("invalid_request", { message: "The body must be a JSON object." });
  const repeated = Object.keys(fromUrl).filter((key) => key in body);
  if (repeated.length)
    throw new ApiError("invalid_request", {
      message: `${repeated.join(", ")} come from the URL, not the body.`,
    });
  return { ...body, ...fromUrl };
}

/**
 * API callers must send content that survives sanitising unchanged: anything the sanitiser
 * would remove is refused (the web editor still stores the sanitised version silently).
 */
async function rejectStripped(
  identity: Identity,
  subject: ImageSubject | null,
  field: string,
  format: "PLAIN" | "RICH_HTML",
  body: string | null,
) {
  if (format !== "RICH_HTML" || !body || body === "<p></p>") return;
  const known = await placeable(identity, subject, [body]);
  let removed: ReturnType<typeof inspectRichHtml>["removed"];
  try {
    removed = inspectRichHtml(body, { images: { known } }).removed;
  } catch {
    // Length limits: the workspace operation reports them as invalid_request.
    return;
  }
  if (removed.length)
    throw new ApiError("content_rejected", {
      message: `${field} contains markup the rich-text schema does not allow.`,
      details: { field, removed },
    });
}

const encodeCursor = (cursor: object | null) =>
  cursor ? Buffer.from(JSON.stringify(cursor)).toString("base64url") : null;
function decodeCursor(value: string | undefined): unknown {
  if (value === undefined) return null;
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw new ApiError("invalid_request", { message: "cursor is not one this API returned." });
  }
}
const flag = (value: "true" | "false" | undefined) =>
  value === undefined ? undefined : value === "true";

function found<T>(value: T | null): T {
  if (value === null) throw new ApiError("not_found");
  return value;
}

async function changeContent(identity: Identity, change: unknown) {
  const valid = parsed(contentChangeSchema, change);
  if (valid.action === "create" || valid.action === "update")
    await rejectStripped(
      identity,
      valid.action === "update" ? { kind: valid.kind, id: valid.id } : null,
      "body",
      valid.bodyFormat,
      valid.body,
    );
  return run(contentFailure, () => applyContentChange(identity, valid));
}

async function changePublication(identity: Identity, change: unknown) {
  const valid = parsed(publicationChangeSchema, change);
  if (valid.action === "create" || valid.action === "update") {
    const subject =
      valid.action === "update" ? { kind: "publication" as const, id: valid.id } : null;
    await rejectStripped(identity, subject, "body", "RICH_HTML", valid.body);
    await rejectStripped(identity, subject, "bodyEn", "RICH_HTML", valid.bodyEn);
  }
  return run(publicationFailure, () => applyPublicationChange(identity, valid));
}

/** The signed-in member's profile id; a token without a linked profile is refused. */
const ownMemberId = (identity: Identity) =>
  run(memberFailure, () => linkedMember(identity).memberId);

const photoErrors: Record<string, ApiErrorCode> = {
  TOO_LARGE: "payload_too_large",
  UNSUPPORTED: "unsupported_media_type",
  INVALID: "invalid_request",
  NOT_FOUND: "not_found",
  FORBIDDEN: "forbidden",
};
async function runPhoto<T>(task: () => Promise<T>) {
  try {
    return await task();
  } catch (error) {
    const code = memberPhotoFailure(error);
    throw new ApiError(
      photoErrors[code] ?? "unavailable",
      code === "UNSUPPORTED" ? { message: "Send a JPEG, PNG, WebP, GIF or HEIC image." } : {},
    );
  }
}

function photoCrop(value: string | undefined) {
  if (value === undefined) return null;
  let crop: unknown;
  try {
    crop = JSON.parse(value);
  } catch {
    throw new ApiError("invalid_request", { message: "crop is not JSON." });
  }
  return parsed(cropSchema, crop);
}

export const handlers: Handlers = {
  async listContent({ identity, query }) {
    const result = await run(contentFailure, () =>
      listAdminContent(identity, {
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.query !== undefined ? { query: query.query } : {}),
        ...(query.mine !== undefined ? { mine: flag(query.mine) } : {}),
        cursor: decodeCursor(query.cursor),
      }),
    );
    return { ...result, nextCursor: encodeCursor(result.nextCursor) };
  },
  createContent: ({ identity, body }) =>
    changeContent(identity, withUrl(body, { action: "create" })),
  async previewContent({ identity, body }) {
    const valid = parsed(contentPreviewSchema, body);
    await rejectStripped(identity, null, "body", valid.bodyFormat, valid.body);
    return run(contentFailure, () => renderContentPreview(identity, valid));
  },
  readContent: async ({ identity, params }) =>
    found(await run(contentFailure, () => readAdminContent(identity, params))),
  updateContent: ({ identity, params, body }) =>
    changeContent(identity, withUrl(body, { action: "update", ...params })),
  publishContent: ({ identity, params, body }) =>
    changeContent(identity, withUrl(body, { action: "publish", ...params })),
  publishContentUpdate: ({ identity, params, body }) =>
    changeContent(identity, withUrl(body, { action: "publish-update", ...params })),
  discardContentChanges: ({ identity, params, body }) =>
    changeContent(identity, withUrl(body, { action: "discard", ...params })),
  unpublishContent: ({ identity, params, body }) =>
    changeContent(identity, withUrl(body, { action: "unpublish", ...params })),
  translateContent: ({ identity, params, body }) =>
    changeContent(identity, withUrl(body, { action: "translate", ...params })),
  readContentDeletion: ({ identity, params, query }) =>
    run(contentFailure, () => readDraftDeletion(identity, { ...params, ...query })),
  deleteContent: ({ identity, params, body }) =>
    changeContent(identity, withUrl(body, { action: "delete", ...params })),

  readPostOptions: ({ identity }) => run(taxonomyFailure, () => readPostOptions(identity)),
  async changeTaxonomy({ identity, body }) {
    const change = parsed(taxonomyChangeSchema, body);
    return { id: await run(taxonomyFailure, () => applyTaxonomyChange(identity, change)) };
  },

  async listPublications({ identity, query }) {
    const result = await run(publicationFailure, () =>
      listAdminPublications(identity, {
        ...(query.query !== undefined ? { query: query.query } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(query.showcase ? { showcase: query.showcase } : {}),
        ...(query.mine !== undefined ? { mine: flag(query.mine) } : {}),
        ...(query.sort ? { sort: query.sort } : {}),
        cursor: decodeCursor(query.cursor),
      }),
    );
    return { ...result, nextCursor: encodeCursor(result.nextCursor) };
  },
  createPublication: ({ identity, body }) =>
    changePublication(identity, withUrl(body, { action: "create" })),
  listPublicationMembers: async ({ identity }) => ({
    members: await run(publicationFailure, () => listPublicationMembers(identity)),
  }),
  async previewPublication({ identity, body }) {
    const input = withUrl(body, {});
    const valid = parsed(operations.previewPublication.body, input);
    await rejectStripped(identity, null, "body", "RICH_HTML", valid.body);
    return { html: await run(publicationFailure, () => renderPublicationPreview(identity, valid)) };
  },
  async lookupDoi({ identity, query }) {
    if ((query.doi === undefined) === (query.title === undefined))
      throw new ApiError("invalid_request", { message: "Give exactly one of doi or title." });
    if (query.doi !== undefined) {
      const doi = parsed(doiSchema, query.doi);
      return {
        paper: await run(publicationFailure, () => lookupPublicationDoi(identity, { doi })),
      };
    }
    const search = parsed(paperSearchSchema, { title: query.title });
    return { papers: await run(publicationFailure, () => searchPublicationDoi(identity, search)) };
  },
  readPublication: async ({ identity, params }) =>
    found(await run(publicationFailure, () => readAdminPublication(identity, params))),
  updatePublication: ({ identity, params, body }) =>
    changePublication(identity, withUrl(body, { action: "update", ...params })),
  publishPublication: ({ identity, params, body }) =>
    changePublication(identity, withUrl(body, { action: "publish", ...params })),
  unpublishPublication: ({ identity, params, body }) =>
    changePublication(identity, withUrl(body, { action: "unpublish", ...params })),
  showcasePublication: ({ identity, params, body }) =>
    changePublication(identity, withUrl(body, { action: "showcase", ...params })),
  readPublicationDeletion: ({ identity, params }) =>
    run(publicationFailure, () => readPublicationDeletion(identity, params)),
  deletePublication: ({ identity, params, body }) =>
    changePublication(identity, withUrl(body, { action: "delete", ...params })),
  async changePublicationAuthorClaim({ identity, params, body }) {
    const change = parsed(authorClaimSchema, withUrl(body, params));
    return run(publicationFailure, () => changeAuthorClaim(identity, change));
  },
  async linkPublicationAuthor({ identity, params, body }) {
    const change = parsed(authorLinkSchema, withUrl(body, params));
    return run(publicationFailure, () => linkPublicationAuthor(identity, change));
  },
  async confirmPublicationDoi({ identity, params, body }) {
    const target = parsed(
      operations.confirmPublicationDoi.body.extend({ id: publicationTarget.id }),
      withUrl(body, params),
    );
    return run(publicationFailure, () => verifyPublicationDoi(identity, target));
  },

  async uploadMedia({ identity, body }) {
    const { file } = body as { file: Buffer };
    try {
      return await storeContentImage(identity, file);
    } catch (error) {
      const code = contentImageFailure(error);
      throw new ApiError(
        code === "TOO_LARGE"
          ? "payload_too_large"
          : code === "UNSUPPORTED"
            ? "unsupported_media_type"
            : code === "INVALID"
              ? "invalid_request"
              : code === "RATE_LIMIT"
                ? "rate_limited"
                : code === "FORBIDDEN"
                  ? "forbidden"
                  : "unavailable",
        code === "UNSUPPORTED"
          ? { message: "Send a JPEG, PNG, WebP, GIF, HEIC or AVIF image." }
          : code === "INVALID"
            ? { message: "The file could not be read as an image." }
            : code === "RATE_LIMIT"
              ? { message: "Too many uploads; use or wait for earlier ones.", retryAfter: 3600 }
              : {},
      );
    }
  },
  async readProfile({ identity }) {
    const item = found(await run(memberFailure, () => readOwnProfile(identity)));
    const photo = (kind: "avatar" | "portrait", updatedAt: Date | null) =>
      updatedAt
        ? { url: memberPhotoPath(item.id, kind, updatedAt), updatedAt: updatedAt.toISOString() }
        : null;
    return {
      id: item.id,
      slug: item.slug,
      url: item.isListed ? `/zh${memberPagePath(item.slug)}` : null,
      isListed: item.isListed,
      version: item.version,
      displayName: item.displayName,
      title: item.title,
      displayNameEn: item.displayNameEn,
      titleEn: item.titleEn,
      publicEmail: item.publicEmail,
      secondaryEmail: item.secondaryEmail,
      websiteUrl: item.websiteUrl,
      office: item.office,
      officeEn: item.officeEn,
      researchInterests: item.researchInterests,
      researchInterestsEn: item.researchInterestsEn,
      bioHtml: item.bioHtml ?? (item.bio ? plainBioHtml(item.bio) : null),
      bioHtmlEn: item.bioHtmlEn,
      photos: {
        avatar: photo("avatar", item.avatarUpdatedAt),
        portrait: photo("portrait", item.portraitUpdatedAt),
      },
      works: {
        publications: item.publications,
        posts: item.posts.map((post) => ({
          ...post,
          publishedAt: post.publishedAt?.toISOString() ?? null,
        })),
      },
    };
  },
  async updateProfile({ identity, body }) {
    const memberId = await ownMemberId(identity);
    const change = parsed(operations.updateProfile.body, withUrl(body, {}));
    const subject = { kind: "member" as const, id: memberId };
    await rejectStripped(identity, subject, "bioHtml", "RICH_HTML", change.bioHtml ?? null);
    await rejectStripped(identity, subject, "bioHtmlEn", "RICH_HTML", change.bioHtmlEn ?? null);
    return run(memberFailure, () => applyOwnProfileChange(identity, change));
  },
  async setProfilePhoto({ identity, params, body }) {
    const memberId = await ownMemberId(identity);
    const upload = body as { file: Buffer; crop?: string };
    const crop = photoCrop(upload.crop);
    const result = await runPhoto(() =>
      storeMemberPhoto(identity, { memberId, kind: params.kind, crop, bytes: upload.file }),
    );
    return {
      ...result,
      url: memberPhotoPath(memberId, result.kind, new Date(result.updatedAt)),
    };
  },
  async removeProfilePhoto({ identity, params, body }) {
    const memberId = await ownMemberId(identity);
    parsed(operations.removeProfilePhoto.body, body);
    return runPhoto(() => removeStoredMemberPhoto(identity, { memberId, kind: params.kind }));
  },
  richTextSchema: async () => richTextSchema(),
  async validateRichText({ identity, body }) {
    apiActor(identity);
    const valid = parsed(contentPreviewSchema, body);
    if (valid.bodyFormat === "PLAIN") {
      if (Array.from(valid.body).length > richTextLimits.plainChars)
        throw new ApiError("invalid_request", { message: "The text is too long." });
      return { ok: true, sanitized: valid.body, removed: [] };
    }
    const known = await placeable(identity, null, [valid.body]);
    try {
      const { html, removed } = inspectRichHtml(valid.body, { images: { known } });
      return { ok: removed.length === 0, sanitized: html, removed };
    } catch {
      throw new ApiError("invalid_request", {
        message: `The body must have 1 to ${richTextLimits.plainChars} characters of text.`,
      });
    }
  },
  openapi: async () => openApiDocument(),
};
