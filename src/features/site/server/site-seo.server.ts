import { readObject } from "@/server/object-storage.server";
import { websiteDb } from "@/server/db.server";
import { resolveSiteSeo, SHARE_IMAGE_SIZE, type SiteSeo } from "@/features/site/lib/site-seo";
import { maxPhotoBytes, PhotoError, withPhotoSlot } from "@/features/members/server/media.server";
import { sniffImageFormat, untrustedImage, type ImageFormat } from "@/server/image-decoding.server";

/** Where the uploaded share image lives in the private bucket (served by /media/site/...). */
export const legacyShareImageKey = "site/share-image.jpg";
export const shareImageKey = (version: number) => `site/share-image/${version}.jpg`;

/** Older uploads used one fixed key. Only a committed upload may select an object. */
export async function readShareImage(version: number) {
  return (await readObject(shareImageKey(version))) ?? readObject(legacyShareImageKey);
}

/*
 * Every public page reads these settings for its head, so they are cached in process for a
 * minute. A save clears this process's copy at once; another replica keeps its copy until the
 * minute is up, which bounds how stale a page can be. A failed read serves the defaults (and
 * retries sooner) so public pages never fail because of this table.
 */
const TTL_MS = 60_000;
const RETRY_MS = 10_000;
let cache: { value: SiteSeo; expires: number } | null = null;

export async function readSiteSeo(): Promise<SiteSeo> {
  if (cache && cache.expires > Date.now()) return cache.value;
  try {
    const row = await websiteDb().siteSeoSettings.findUnique({ where: { id: 1 } });
    const value = resolveSiteSeo(row);
    cache = { value, expires: Date.now() + TTL_MS };
    return value;
  } catch {
    console.error("Website SEO settings read failed; using defaults");
    const value = resolveSiteSeo(null);
    cache = { value, expires: Date.now() + RETRY_MS };
    return value;
  }
}

export function forgetSiteSeo() {
  cache = null;
}

const acceptedFormats = new Set<ImageFormat>(["jpeg", "png", "webp"]);

/** 1200×630 cover crop, EXIF orientation applied, re-encoded as JPEG without metadata. */
export async function processShareImage(input: Buffer): Promise<Buffer> {
  if (input.byteLength > maxPhotoBytes) throw new PhotoError("TOO_LARGE");
  const format = sniffImageFormat(input);
  if (!format || !acceptedFormats.has(format)) throw new PhotoError("UNSUPPORTED");
  return withPhotoSlot(async () => {
    try {
      const image = untrustedImage(input);
      const meta = await image.metadata();
      if (meta.format !== format) throw new PhotoError("UNSUPPORTED");
      return await image
        .rotate()
        .resize(SHARE_IMAGE_SIZE.width, SHARE_IMAGE_SIZE.height, { fit: "cover" })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85, mozjpeg: true })
        .toBuffer();
    } catch (error) {
      if (error instanceof PhotoError) throw error;
      throw new PhotoError("INVALID");
    }
  });
}
