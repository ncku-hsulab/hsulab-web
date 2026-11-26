import { websiteDb } from "@/server/db.server";

/** The tour revision this member finished or closed, or null when never. */
export async function readTourVersion(memberId: string): Promise<number | null> {
  const row = await websiteDb().memberTourProgress.findUnique({
    where: { memberId },
    select: { version: true },
  });
  return row?.version ?? null;
}

/** Records the revision; an older tab never lowers what a newer one saved. */
export async function saveTourVersion(memberId: string, version: number): Promise<void> {
  const db = websiteDb();
  await db.$transaction(async (tx) => {
    const current = await tx.memberTourProgress.findUnique({ where: { memberId } });
    if (current && current.version >= version) return;
    await tx.memberTourProgress.upsert({
      where: { memberId },
      create: { memberId, version },
      update: { version },
    });
  });
}
