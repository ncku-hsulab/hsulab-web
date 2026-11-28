import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

/**
 * The site's private S3-compatible bucket (RustFS): member photos, the share image and
 * images in rich-text bodies. Nothing here decodes images, so the booking worker can delete
 * objects without loading the image decoder.
 */

/** Storage is not configured or did not answer. */
export class ObjectStorageUnavailable extends Error {
  readonly code = "UNAVAILABLE" as const;
  constructor() {
    super("UNAVAILABLE");
  }
}

type Config = { client: S3Client; bucket: string };
let config: Config | null | undefined;

/** The S3 client from S3_* settings, or null when storage is not configured. */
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

export function objectStorageReady() {
  return storage() !== null;
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  const target = storage();
  if (!target) throw new ObjectStorageUnavailable();
  await target.client.send(
    new PutObjectCommand({ Bucket: target.bucket, Key: key, Body: body, ContentType: contentType }),
  );
}

export async function deleteObject(key: string) {
  const target = storage();
  if (!target) throw new ObjectStorageUnavailable();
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
