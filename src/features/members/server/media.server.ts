import type sharp from "sharp";
import { maxPhotoBytes } from "@/features/members/lib/photo-limits";
import {
  ImageBusyError,
  sniffImageFormat,
  untrustedImage,
  withImageSlot,
  type ImageFormat,
} from "@/server/image-decoding.server";
import {
  deleteObject,
  ObjectStorageUnavailable,
  objectStorageReady,
  putObject,
  readObject,
} from "@/server/object-storage.server";

/** Member photo kinds: a square avatar and a portrait for the profile page. */
export const photoKinds = {
  avatar: { width: 512, height: 512 },
  portrait: { width: 900, height: 1200 },
} as const;
export type PhotoKind = keyof typeof photoKinds;

export { maxPhotoBytes };
// Raster formats only; SVG and other vector or document formats are refused before decoding.
const acceptedFormats = new Set<ImageFormat>(["jpeg", "png", "webp", "gif", "heif"]);

export class PhotoError extends Error {
  constructor(public readonly code: "INVALID" | "TOO_LARGE" | "UNSUPPORTED" | "UNAVAILABLE") {
    super(code);
  }
}

export function photoStorageReady() {
  return objectStorageReady();
}

const photoKey = (memberId: string, kind: PhotoKind) => `members/${memberId}/${kind}.webp`;

export type Crop = { x: number; y: number; width: number; height: number };

/** The largest centred area of a `width`×`height` image with the kind's aspect ratio. */
export function centredCrop(width: number, height: number, kind: PhotoKind): Crop {
  const target = photoKinds[kind].width / photoKinds[kind].height;
  if (width / height > target) {
    const share = (height * target) / width;
    return { x: (1 - share) / 2, y: 0, width: share, height: 1 };
  }
  const share = width / target / height;
  return { x: 0, y: (1 - share) / 2, width: 1, height: share };
}

/**
 * Decodes the upload, applies EXIF orientation, crops the chosen area (fractions of the
 * image; null: the centred area at the kind's aspect ratio), resizes to the kind's size and
 * re-encodes as WebP without any metadata.
 */
export async function processPhoto(
  input: Buffer,
  kind: PhotoKind,
  chosen: Crop | null,
): Promise<Buffer> {
  if (input.byteLength > maxPhotoBytes) throw new PhotoError("TOO_LARGE");
  const format = sniffImageFormat(input);
  if (!format || !acceptedFormats.has(format)) throw new PhotoError("UNSUPPORTED");
  return withPhotoSlot(async () => {
    let image: ReturnType<typeof sharp>;
    let width: number;
    let height: number;
    try {
      image = untrustedImage(input);
      const meta = await image.metadata();
      // The decoder must agree with the leading bytes.
      if (meta.format !== format) throw new PhotoError("UNSUPPORTED");
      // Orientation 5–8 swaps width and height after rotation.
      const swapped = (meta.orientation ?? 1) >= 5;
      width = (swapped ? meta.height : meta.width) ?? 0;
      height = (swapped ? meta.width : meta.height) ?? 0;
      if (!width || !height) throw new PhotoError("INVALID");
    } catch (error) {
      if (error instanceof PhotoError) throw error;
      throw new PhotoError("INVALID");
    }
    const crop = chosen ?? centredCrop(width, height, kind);
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    const left = Math.round(clamp(crop.x) * width);
    const top = Math.round(clamp(crop.y) * height);
    const cropWidth = Math.max(1, Math.min(width - left, Math.round(clamp(crop.width) * width)));
    const cropHeight = Math.max(1, Math.min(height - top, Math.round(clamp(crop.height) * height)));
    const size = photoKinds[kind];
    try {
      return await image
        .rotate()
        .extract({ left, top, width: cropWidth, height: cropHeight })
        .resize(size.width, size.height, { fit: "cover" })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new PhotoError("INVALID");
    }
  });
}

/** Image work waits for a free slot; a full queue reads as a temporary outage. */
export async function withPhotoSlot<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await withImageSlot(work);
  } catch (error) {
    if (error instanceof ImageBusyError) throw new PhotoError("UNAVAILABLE");
    throw error;
  }
}

export async function putPhoto(memberId: string, kind: PhotoKind, body: Buffer) {
  await asPhotoError(() => putObject(photoKey(memberId, kind), body, "image/webp"));
}

export async function deletePhoto(memberId: string, kind: PhotoKind) {
  await asPhotoError(() => deleteObject(photoKey(memberId, kind)));
}

/** Missing storage reads as the photo error callers already map. */
export async function asPhotoError<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ObjectStorageUnavailable) throw new PhotoError("UNAVAILABLE");
    throw error;
  }
}

/** The stored WebP bytes, or null when the object is missing. */
export async function readPhoto(memberId: string, kind: PhotoKind): Promise<Uint8Array | null> {
  return readObject(photoKey(memberId, kind));
}
