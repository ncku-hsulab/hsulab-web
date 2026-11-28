import { websiteDb } from "@/server/db.server";
import { deleteObject } from "@/server/object-storage.server";
import { contentImageLimits } from "@/features/rich-text/lib/content-images";

/**
 * Deletes content images that no item has used for 24 hours: uploads never saved into a body,
 * and images removed from every body or whose items were deleted. Runs in the booking worker.
 * Each image is locked, its object deleted, then its row; a save that attaches the image
 * meanwhile waits for the lock and then fails instead of pointing at a deleted object, and a
 * failed object delete keeps the row for the next run.
 */
export async function collectContentImages(now = new Date(), batch = 50) {
  const db = websiteDb();
  const before = new Date(now.getTime() - contentImageLimits.orphanHours * 60 * 60 * 1000);
  const candidates = await db.contentImage.findMany({
    where: { orphanedAt: { lt: before }, uses: { none: {} } },
    select: { id: true },
    orderBy: { orphanedAt: "asc" },
    take: batch,
  });
  let deleted = 0;
  for (const { id } of candidates) {
    const removed = await db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ storageKey: string }[]>`
        SELECT i."storageKey" FROM "ContentImage" i
        WHERE i.id = ${id} AND i."orphanedAt" < ${before}
          AND NOT EXISTS (SELECT 1 FROM "ContentImageUse" u WHERE u."imageId" = i.id)
        FOR UPDATE SKIP LOCKED`;
      if (!row) return false;
      await deleteObject(row.storageKey);
      await tx.contentImage.delete({ where: { id } });
      return true;
    });
    if (removed) deleted++;
  }
  return { deleted };
}
