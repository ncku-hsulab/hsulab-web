import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { auditActor, requireAdmin } from "@/features/auth/server/permissions.server";
import {
  maxPhotoBytes,
  PhotoError,
  photoStorageReady,
} from "@/features/members/server/media.server";
import { deleteObject, ObjectStorageUnavailable, putObject } from "@/server/object-storage.server";
import {
  groupColumns,
  overridesFor,
  resolveSiteSeo,
  seoGroupInput,
  type SeoGroup,
} from "@/features/site/lib/site-seo";
import { forgetSiteSeo, processShareImage, readSiteSeo, SHARE_IMAGE_KEY } from "./site-seo.server";

type Identity = Awaited<ReturnType<typeof currentIdentity>>;
type Code = "FORBIDDEN" | "INVALID" | "TOO_LARGE" | "UNSUPPORTED" | "UNAVAILABLE";

export class SiteSeoError extends Error {
  constructor(public readonly code: Code) {
    super(code);
  }
}

const admin = (identity: Identity) => requireAdmin(identity, (code) => new SiteSeoError(code));
const jsonColumns = new Set([
  "keywordsZh",
  "keywordsEn",
  "universityAlternates",
  "collegeAlternates",
]);
/** Prisma needs DbNull, not null, to clear a JSON column. */
const columnsData = (columns: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(columns).map(([key, value]) => [
      key,
      value === null && jsonColumns.has(key) ? Prisma.DbNull : value,
    ]),
  );

/** Writes the columns and an audit entry in one transaction, then drops the cached copy. */
async function write(identity: Identity, columns: Record<string, unknown>, action: string) {
  const actor = admin(identity);
  const db = websiteDb();
  const data = columnsData(columns);
  await db.$transaction(async (tx) => {
    const row = await tx.siteSeoSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: { ...data, version: { increment: 1 } },
      select: { version: true },
    });
    await tx.contentAudit.create({
      data: {
        ...auditActor(actor),
        kind: "site-seo",
        contentId: "site",
        action,
        version: row.version,
      },
    });
  });
  forgetSiteSeo();
}

/** Saves one group (homepage text, keywords or affiliation); defaults are stored as null. */
export const saveSiteSeoGroup = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  admin(identity);
  const parsed = seoGroupInput.safeParse(input);
  if (!parsed.success) throw new SiteSeoError("INVALID");
  const current = await readSiteSeo();
  await write(identity, overridesFor(parsed.data, current), `seo-${parsed.data.group}`);
});

const groupSchema = z.enum(["home", "keywords", "affiliation", "image"]);

/** Back to the built-in defaults for one group; the image group also deletes the upload. */
export const resetSiteSeoGroup = createServerOnlyFn(async (identity: Identity, group: SeoGroup) => {
  admin(identity);
  const columns = Object.fromEntries(groupColumns[group].map((column) => [column, null]));
  await write(identity, columns, group === "image" ? "share-image-reset" : `reset-${group}`);
  // The record goes first: a failed delete only leaves an unreachable object behind.
  if (group === "image")
    await deleteObject(SHARE_IMAGE_KEY).catch(() => {
      console.error("Website share image object could not be deleted");
    });
});

export const storeShareImage = createServerOnlyFn(async (identity: Identity, bytes: Buffer) => {
  admin(identity);
  const jpeg = await processShareImage(bytes);
  await putObject(SHARE_IMAGE_KEY, jpeg, "image/jpeg");
  await write(identity, { shareImageUpdatedAt: new Date() }, "share-image-set");
});

function failure(error: unknown): Code {
  if (
    error instanceof SiteSeoError ||
    error instanceof PhotoError ||
    error instanceof ObjectStorageUnavailable
  )
    return error.code;
  console.error("Website SEO settings operation failed");
  return "UNAVAILABLE";
}

/** The settings page: what is published now, the defaults, and which groups are overridden. */
export const getSiteSeoSettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  try {
    admin(await currentIdentity());
    const row = await websiteDb().siteSeoSettings.findUnique({ where: { id: 1 } });
    const overridden = Object.fromEntries(
      (Object.keys(groupColumns) as SeoGroup[]).map((group) => [
        group,
        groupColumns[group].some((column) => row?.[column as keyof typeof row] != null),
      ]),
    ) as Record<SeoGroup, boolean>;
    return {
      ok: true as const,
      seo: resolveSiteSeo(row),
      defaults: resolveSiteSeo(null),
      overridden,
      imageUpload: photoStorageReady(),
    };
  } catch (error) {
    return { ok: false as const, error: failure(error) };
  }
});

export const saveSiteSeoFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => data)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      await saveSiteSeoGroup(await currentIdentity(), data);
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });

export const resetSiteSeoFn = createServerFn({ method: "POST" })
  .validator(z.strictObject({ group: groupSchema }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      await resetSiteSeoGroup(await currentIdentity(), data.group);
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });

/** Multipart upload with one `file`: JPEG, PNG or WebP up to 8 MB. */
export const uploadShareImageFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Expected form data");
    return data;
  })
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const identity = await currentIdentity();
      admin(identity);
      const file = data.get("file");
      if (!(file instanceof File)) throw new SiteSeoError("INVALID");
      if (file.size > maxPhotoBytes) throw new SiteSeoError("TOO_LARGE");
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
        throw new SiteSeoError("UNSUPPORTED");
      await storeShareImage(identity, Buffer.from(await file.arrayBuffer()));
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });
