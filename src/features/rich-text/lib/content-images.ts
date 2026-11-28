/**
 * Images in rich-text bodies: uploads only, served by this site at `/media/content/<id>`.
 * Shared by the editor (what it inserts and accepts on paste), the server sanitiser and the
 * published rich-text schema.
 */

/** The only `src` an image in a body may have. */
export const contentImageSrcPattern = /^\/media\/content\/(c[a-z0-9]{24})$/;
/** Finds every image id an HTML body refers to (attachment only uses ids, never URLs). */
const contentImageSrcGlobal = /\/media\/content\/(c[a-z0-9]{24})(?![a-z0-9])/g;

export const contentImagePath = (id: string) => `/media/content/${id}`;

export function contentImageId(src: string | null | undefined): string | null {
  return src ? (contentImageSrcPattern.exec(src.trim())?.[1] ?? null) : null;
}

/** Ids mentioned anywhere in the given bodies, in first-seen order. */
export function contentImageIdsIn(...bodies: (string | null | undefined)[]): string[] {
  const ids = new Set<string>();
  for (const body of bodies)
    if (body) for (const match of body.matchAll(contentImageSrcGlobal)) ids.add(match[1]!);
  return [...ids];
}

export const contentImageLimits = {
  /** Largest accepted upload. */
  maxBytes: 8 * 1024 * 1024,
  /** Stored images fit inside this box (never enlarged). */
  maxEdge: 2400,
  /** Characters of alternative text. */
  altChars: 300,
  /** Uploads per member per hour. */
  uploadsPerHour: 60,
  /** Uploaded images not yet used by any item, per member. */
  pendingPerMember: 100,
  /** Unused images are deleted this long after they were uploaded or last removed. */
  orphanHours: 24,
} as const;

/** Formats the server decodes; everything else (SVG included) is refused. */
export const contentImageAccept = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/avif";

/** The workspace message when publishing is refused for images without alternative text. */
export function missingAltMessage(
  images: readonly { position: number; field?: "body" | "bodyEn" }[] | undefined,
): string {
  if (!images?.length) return "每張圖片都需要替代文字才能發布，請在圖片下方填寫。";
  const where = images
    .map(
      (image) =>
        `${image.field === "bodyEn" ? "英文內容" : image.field === "body" ? "中文內容" : ""}第 ${image.position} 張`,
    )
    .join("、");
  return `還有 ${images.length} 張圖片沒有替代文字（${where}）。請在圖片下方填寫後再發布。`;
}
