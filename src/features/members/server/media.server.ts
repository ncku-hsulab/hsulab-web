import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type sharp from "sharp";
import {
  ImageBusyError,
  sniffImageFormat,
  untrustedImage,
  withImageSlot,
  type ImageFormat,
} from "@/server/image-decoding.server";

/** Member photo kinds: a square avatar and a portrait for the profile page. */
export const photoKinds = {
  avatar: { width: 512, height: 512 },
  portrait: { width: 900, height: 1200 },
} as const;
export type PhotoKind = keyof typeof photoKinds;

export const maxPhotoBytes = 8 * 1024 * 1024;
// Raster formats only; SVG and other vector or document formats are refused before decoding.
const acceptedFormats = new Set<ImageFormat>(["jpeg", "png", "webp", "gif", "heif"]);

export class PhotoError extends Error {
  constructor(public readonly code: "INVALID" | "TOO_LARGE" | "UNSUPPORTED" | "UNAVAILABLE") {
    super(code);
  }
}

type Config = { client: S3Client; bucket: string };
let config: Config | null | undefined;

/** The S3 client from S3_* settings, or null when photo storage is not configured. */
function storage(): Config | null {
  if (config !== undefined) return config;
  const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  if (!S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    config = null;
    return config;
  }
  config = {
    bucket: S3_BUCKET,
    client: new S3Client({
      region: S3_REGION || "us-east-1",
      ...(S3_ENDPOINT ? { endpoint: S3_ENDPOINT } : {}),
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
      credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    }),
  };
  return config;
}

export function photoStorageReady() {
  return storage() !== null;
}

const photoKey = (memberId: string, kind: PhotoKind) => `members/${memberId}/${kind}.webp`;

export type Crop = { x: number; y: number; width: number; height: number };

/**
 * Decodes the upload, applies EXIF orientation, crops the chosen area (fractions of the
 * image), resizes to the kind's size and re-encodes as WebP without any metadata.
 */
export async function processPhoto(input: Buffer, kind: PhotoKind, crop: Crop): Promise<Buffer> {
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
  await putObject(photoKey(memberId, kind), body, "image/webp");
}

export async function deletePhoto(memberId: string, kind: PhotoKind) {
  await deleteObject(photoKey(memberId, kind));
}

/** The stored WebP bytes, or null when the object is missing. */
export async function readPhoto(memberId: string, kind: PhotoKind): Promise<Uint8Array | null> {
  return readObject(photoKey(memberId, kind));
}

/* The same private bucket also holds site-wide images (the share preview image). */

export async function putObject(key: string, body: Buffer, contentType: string) {
  const target = storage();
  if (!target) throw new PhotoError("UNAVAILABLE");
  await target.client.send(
    new PutObjectCommand({ Bucket: target.bucket, Key: key, Body: body, ContentType: contentType }),
  );
}

export async function deleteObject(key: string) {
  const target = storage();
  if (!target) throw new PhotoError("UNAVAILABLE");
  await target.client.send(new DeleteObjectCommand({ Bucket: target.bucket, Key: key }));
}

/** The stored bytes, or null when the object is missing or storage is not configured. */
export async function readObject(key: string): Promise<Uint8Array | null> {
  const target = storage();
  if (!target) return null;
  try {
    const result = await target.client.send(
      new GetObjectCommand({ Bucket: target.bucket, Key: key }),
    );
    return result.Body ? await result.Body.transformToByteArray() : null;
  } catch (error) {
    if (error instanceof NoSuchKey) return null;
    throw error;
  }
}
