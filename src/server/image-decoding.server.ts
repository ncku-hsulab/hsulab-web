import sharp, { type SharpOptions } from "sharp";

/**
 * Untrusted image uploads (member photos, the share image) go through here before libvips
 * sees them. The bytes must start like one of the accepted raster formats; libvips may only
 * load those formats (SVG, PDF, TIFF and the rest stay blocked for this whole process); and
 * decoding is bounded in pixels, time and how many images are worked on at once.
 */

export type ImageFormat = "jpeg" | "png" | "webp" | "gif" | "heif";

// libvips loader classes for the accepted formats; every other loader is blocked.
sharp.block({ operation: ["VipsForeignLoad"] });
sharp.unblock({
  operation: [
    "VipsForeignLoadJpegBuffer",
    "VipsForeignLoadPngBuffer",
    "VipsForeignLoadWebpBuffer",
    "VipsForeignLoadNsgifBuffer",
    "VipsForeignLoadHeifBuffer",
  ],
});

// ISO BMFF brands for HEIF and AVIF stills and sequences (libvips reports both as "heif").
const heifBrands = new Set([
  "heic",
  "heix",
  "heim",
  "heis",
  "hevc",
  "hevm",
  "hevs",
  "hevx",
  "mif1",
  "msf1",
  "avif",
  "avis",
]);

/** The format the leading bytes claim, or null for anything else. */
export function sniffImageFormat(input: Uint8Array): ImageFormat | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...input.subarray(start, end));
  if (input.length >= 3 && input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff)
    return "jpeg";
  if (
    input.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => input[i] === byte)
  )
    return "png";
  if (input.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (input.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "gif";
  if (input.length >= 12 && ascii(4, 8) === "ftyp" && heifBrands.has(ascii(8, 12))) return "heif";
  return null;
}

/** Decoder limits for every untrusted image, metadata reads included. */
export const untrustedImageOptions = {
  failOn: "error",
  limitInputPixels: 50_000_000,
} as const satisfies SharpOptions;
/** Longest one image may take to process before libvips stops it. */
export const imageTimeout = { seconds: 10 };

/** A pipeline for bytes already sniffed as an accepted format. */
export const untrustedImage = (input: Buffer) =>
  sharp(input, untrustedImageOptions).timeout(imageTimeout);

// A 50-megapixel decode needs a few hundred MB; only a couple run at once, a few wait.
const slots = { running: 0, limit: 2, maxWaiting: 8 };
const waiting: (() => void)[] = [];

export class ImageBusyError extends Error {}

/** Runs `work` when an image slot is free; refuses when too many are already waiting. */
export async function withImageSlot<T>(work: () => Promise<T>): Promise<T> {
  if (slots.running >= slots.limit) {
    if (waiting.length >= slots.maxWaiting) throw new ImageBusyError();
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else slots.running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    // The slot passes straight to the next waiter, so `running` stays the same.
    if (next) next();
    else slots.running--;
  }
}
