import { createServerOnlyFn } from "@tanstack/react-start";
import type sharp from "sharp";
import type { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { newId } from "@/server/ids.server";
import { deleteObject, putObject } from "@/server/object-storage.server";
import { sniffImageFormat, untrustedImage, type ImageFormat } from "@/server/image-decoding.server";
import { PhotoError, withPhotoSlot } from "@/features/members/server/media.server";
import {
  ownItemsOnly,
  requireMember,
  type Actor,
  type Identity,
} from "@/features/auth/server/permissions.server";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";
import {
  contentImageIdsIn,
  contentImageLimits,
  contentImagePath,
} from "@/features/rich-text/lib/content-images";
import { contentImageIdsInStoredHtml, type KnownImage } from "./rich-content.server";

/**
 * Images uploaded for rich-text bodies. An upload belongs to nobody but its uploader until a
 * saved body uses it; from then on, who may load it follows the items that use it (public
 * once any of them is public). Saving a body rewrites its uses; deleting an item drops them;
 * the worker deletes images left without uses (content-image-gc.server.ts).
 */

/**
 * `member`: a member's public-page biography (bioHtml / bioHtmlEn). `<kind>-revision`: the
 * unpublished draft revision of a published item (never public until it is published).
 */
export type ImageSubjectKind =
  | "news"
  | "blog"
  | "page"
  | "publication"
  | "member"
  | "news-revision"
  | "blog-revision"
  | "page-revision";
export type ImageSubject = { kind: ImageSubjectKind; id: string };
type Db = Prisma.TransactionClient;
type Use = { subjectKind: string; subjectId: string };

type Code = "FORBIDDEN" | "INVALID" | "TOO_LARGE" | "UNSUPPORTED" | "RATE_LIMIT" | "UNAVAILABLE";
export class ContentImageError extends Error {
  constructor(public readonly code: Code) {
    super(code);
  }
}

/** The workspace error code for an upload failure (logs unexpected ones). */
export function contentImageFailure(error: unknown): Code {
  if (error instanceof ContentImageError) return error.code;
  console.error("Website content image upload failed");
  return "UNAVAILABLE";
}

const acceptedFormats = new Set<ImageFormat>(["jpeg", "png", "webp", "gif", "heif"]);
const storageKey = (id: string) => `content/${id}.webp`;

/**
 * Checks the real format, applies EXIF orientation, fits the image inside the size limit
 * (never enlarging) and re-encodes it as WebP without any metadata (EXIF, GPS, ICC, XMP).
 * Animated images keep their first frame.
 */
export async function processContentImage(
  input: Buffer,
): Promise<{ webp: Buffer; width: number; height: number }> {
  if (input.byteLength > contentImageLimits.maxBytes) throw new ContentImageError("TOO_LARGE");
  const format = sniffImageFormat(input);
  if (!format || !acceptedFormats.has(format)) throw new ContentImageError("UNSUPPORTED");
  try {
    return await withPhotoSlot(async () => {
      let image: ReturnType<typeof sharp>;
      try {
        image = untrustedImage(input);
        const meta = await image.metadata();
        // The decoder must agree with the leading bytes.
        if (meta.format !== format) throw new ContentImageError("UNSUPPORTED");
        if (!meta.width || !meta.height) throw new ContentImageError("INVALID");
      } catch (error) {
        if (error instanceof ContentImageError) throw error;
        throw new ContentImageError("INVALID");
      }
      try {
        const { data, info } = await image
          .rotate()
          .resize(contentImageLimits.maxEdge, contentImageLimits.maxEdge, {
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer({ resolveWithObject: true });
        return { webp: data, width: info.width, height: info.height };
      } catch {
        throw new ContentImageError("INVALID");
      }
    });
  } catch (error) {
    if (error instanceof PhotoError) throw new ContentImageError("UNAVAILABLE");
    throw error;
  }
}

/** Any website role may upload; the image stays private to them until a saved body uses it. */
export const storeContentImage = createServerOnlyFn(async (identity: Identity, bytes: Buffer) => {
  const actor = requireMember(identity, (code) => new ContentImageError(code));
  const db = websiteDb();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const [recent, pending] = await Promise.all([
    db.contentImage.count({
      where: { uploaderId: actor.actorMemberId, createdAt: { gt: hourAgo } },
    }),
    db.contentImage.count({
      where: { uploaderId: actor.actorMemberId, orphanedAt: { not: null } },
    }),
  ]);
  if (recent >= contentImageLimits.uploadsPerHour || pending >= contentImageLimits.pendingPerMember)
    throw new ContentImageError("RATE_LIMIT");
  const { webp, width, height } = await processContentImage(bytes);
  const id = newId();
  const key = storageKey(id);
  try {
    await putObject(key, webp, "image/webp");
  } catch {
    throw new ContentImageError("UNAVAILABLE");
  }
  try {
    await db.contentImage.create({
      data: {
        id,
        uploaderId: actor.actorMemberId,
        storageKey: key,
        width,
        height,
        bytes: webp.byteLength,
      },
    });
  } catch (error) {
    await deleteObject(key).catch(() => undefined);
    throw error;
  }
  return { id, url: contentImagePath(id), width, height };
});

type Viewer = { memberId: string; level: WebsiteLevel } | null;
type UseState = { public: boolean; editable: boolean; visible: boolean };

/** For each use: whether its item is public, editable by the viewer, or readable by them. */
async function useStates(db: Db, viewer: Viewer, uses: Use[]): Promise<UseState[]> {
  // A draft revision belongs to its item but is never public or readable beyond its editors.
  const itemKind = (use: Use) => use.subjectKind.replace(/-revision$/, "");
  const ids = (kinds: string[]) =>
    uses.filter((use) => kinds.includes(itemKind(use))).map((use) => use.subjectId);
  const memberId = viewer?.memberId ?? "";
  const [posts, pages, publications, members] = await Promise.all([
    db.post.findMany({
      where: { id: { in: ids(["news", "blog"]) } },
      select: {
        id: true,
        kind: true,
        status: true,
        authors: { where: { memberId }, select: { memberId: true } },
      },
    }),
    db.customPage.findMany({
      where: { id: { in: ids(["page"]) } },
      select: { id: true, status: true, visibility: true },
    }),
    db.publication.findMany({
      where: { id: { in: ids(["publication"]) } },
      select: {
        id: true,
        status: true,
        authors: { where: { memberId }, select: { memberId: true } },
      },
    }),
    db.member.findMany({
      where: { id: { in: ids(["member"]) } },
      select: { id: true, isListed: true },
    }),
  ]);
  const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]));
  const [postById, pageById, publicationById, memberById] = [
    byId(posts),
    byId(pages),
    byId(publications),
    byId(members),
  ];
  const editor = viewer !== null && hasLevel(viewer.level, "editor");
  const states: UseState[] = [];
  for (const use of uses) {
    const revision = use.subjectKind !== itemKind(use);
    const post = postById.get(use.subjectId);
    const page = pageById.get(use.subjectId);
    const publication = publicationById.get(use.subjectId);
    const member = memberById.get(use.subjectId);
    switch (itemKind(use)) {
      case "news":
      case "blog": {
        if (!post) break;
        const editable = editor || (post.kind === "BLOG" && post.authors.length > 0);
        const isPublic = !revision && post.status === "PUBLISHED";
        states.push({ public: isPublic, editable: viewer !== null && editable, visible: isPublic });
        break;
      }
      case "page": {
        if (!page) break;
        const published = !revision && page.status === "PUBLISHED";
        const isPublic = published && page.visibility === "PUBLIC";
        // Internal pages are read by any signed-in website role.
        const readable = published && viewer !== null;
        states.push({ public: isPublic, editable: editor, visible: isPublic || readable });
        break;
      }
      case "publication": {
        if (!publication) break;
        const editable = editor || publication.authors.length > 0;
        const isPublic = publication.status === "PUBLISHED";
        states.push({ public: isPublic, editable: viewer !== null && editable, visible: isPublic });
        break;
      }
      case "member":
        // A biography is public while its profile is listed; only the member edits it here
        // (administrators are allowed separately).
        if (member)
          states.push({
            public: member.isListed,
            editable: viewer !== null && viewer.memberId === member.id,
            visible: member.isListed,
          });
        break;
    }
  }
  return states;
}

const viewerOf = (actor: Pick<Actor, "actorMemberId" | "level">): Viewer => ({
  memberId: actor.actorMemberId,
  level: actor.level,
});

/**
 * Whether `/media/content/<id>` may be served: to everyone once a public item uses it;
 * otherwise to its uploader, administrators, and whoever may edit (or, for an internal
 * page, read) an item that uses it. A missing image and a forbidden one look the same.
 */
export async function contentImageAccess(
  imageId: string,
  viewer: Viewer,
): Promise<{ storageKey: string; public: boolean } | null> {
  const db = websiteDb();
  const image = await db.contentImage.findUnique({
    where: { id: imageId },
    select: {
      storageKey: true,
      uploaderId: true,
      uses: { select: { subjectKind: true, subjectId: true } },
    },
  });
  if (!image) return null;
  const states = image.uses.length ? await useStates(db, viewer, image.uses) : [];
  if (states.some((state) => state.public)) return { storageKey: image.storageKey, public: true };
  if (!viewer) return null;
  const allowed =
    viewer.level === "admin" ||
    image.uploaderId === viewer.memberId ||
    states.some((state) => state.editable || state.visible);
  return allowed ? { storageKey: image.storageKey, public: false } : null;
}

/**
 * The images in `bodies` the actor may place in `subject` (null: not saved yet), with their
 * stored sizes, for the sanitiser. Editors and administrators may place any upload; a member
 * places their own uploads, images the item already uses, and images used by an item they
 * may edit or that is public. Anything else is removed (or, on the API, refused).
 */
export async function placeableImages(
  db: Db,
  actor: Actor,
  subject: ImageSubject | null,
  bodies: (string | null | undefined)[],
): Promise<Map<string, KnownImage>> {
  // Candidates only (text mentions included): the sanitiser keeps an image only if it is an
  // <img> in the body, so a superset here grants nothing. Uses come from stored HTML.
  const ids = contentImageIdsIn(...bodies);
  const known = new Map<string, KnownImage>();
  if (!ids.length) return known;
  const rows = await db.contentImage.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      width: true,
      height: true,
      uploaderId: true,
      uses: { select: { subjectKind: true, subjectId: true } },
    },
  });
  const anyImage = !ownItemsOnly(actor);
  for (const row of rows) {
    let allowed =
      anyImage ||
      row.uploaderId === actor.actorMemberId ||
      row.uses.some(
        (use) => subject && use.subjectKind === subject.kind && use.subjectId === subject.id,
      );
    if (!allowed && row.uses.length) {
      const states = await useStates(db, viewerOf(actor), row.uses);
      allowed = states.some((state) => state.public || state.editable);
    }
    if (allowed) known.set(row.id, { width: row.width, height: row.height });
  }
  return known;
}

/** Images that lose their last use start the 24-hour countdown to deletion. */
async function markOrphans(db: Db, ids: string[]) {
  if (!ids.length) return;
  await db.contentImage.updateMany({
    where: { id: { in: ids }, orphanedAt: null, uses: { none: {} } },
    data: { orphanedAt: new Date() },
  });
}

/**
 * Makes `subject`'s uses exactly the images its stored bodies display. `storedBodies` must be
 * sanitised HTML as saved (the `<img>` elements it keeps are what counts, see
 * `contentImageIdsInStoredHtml`); never pass raw input here.
 */
export async function syncImageUses(
  db: Db,
  subject: ImageSubject,
  storedBodies: (string | null | undefined)[],
) {
  const wanted = new Set(contentImageIdsInStoredHtml(...storedBodies));
  const where = { subjectKind: subject.kind, subjectId: subject.id };
  const existing = new Set(
    (await db.contentImageUse.findMany({ where, select: { imageId: true } })).map(
      (use) => use.imageId,
    ),
  );
  const added = [...wanted].filter((id) => !existing.has(id));
  const removed = [...existing].filter((id) => !wanted.has(id));
  if (added.length) {
    // Taking the use first also locks the image row against a concurrent cleanup.
    await db.contentImage.updateMany({ where: { id: { in: added } }, data: { orphanedAt: null } });
    await db.contentImageUse.createMany({
      data: added.map((imageId) => ({ imageId, ...where })),
      skipDuplicates: true,
    });
  }
  if (removed.length) {
    await db.contentImageUse.deleteMany({ where: { ...where, imageId: { in: removed } } });
    await markOrphans(db, removed);
  }
}

/** Deleting an item: its images lose this use (and are cleaned up if nothing else uses them). */
export async function releaseImageUses(db: Db, subject: ImageSubject) {
  await syncImageUses(db, subject, []);
}

/**
 * For the deletion review: images only these subjects use (deleted with them) and shared
 * ones. Pass an item together with its draft revision to count each image once.
 */
export async function imageUseCounts(db: Db, ...subjects: ImageSubject[]) {
  const ours = (use: Use) =>
    subjects.some((subject) => use.subjectKind === subject.kind && use.subjectId === subject.id);
  const images = await db.contentImage.findMany({
    where: {
      uses: {
        some: {
          OR: subjects.map((subject) => ({ subjectKind: subject.kind, subjectId: subject.id })),
        },
      },
    },
    select: { uses: { select: { subjectKind: true, subjectId: true } } },
  });
  const only = images.filter((image) => image.uses.every(ours)).length;
  return { images: only, sharedImages: images.length - only };
}
