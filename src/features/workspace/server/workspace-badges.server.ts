import { websiteDb } from "@/server/db.server";

export async function readWorkspaceBadges(memberId: string, canManage: boolean) {
  const db = websiteDb();
  const [pending, drafts] = await Promise.all([
    db.bookingParticipant.count({
      where: {
        memberId,
        response: "PENDING",
        expiresAt: { gt: new Date() },
        booking: { status: { in: ["PENDING", "CONFIRMED"] } },
      },
    }),
    canManage
      ? Promise.all([
          db.post.count({ where: { kind: "BLOG", status: "DRAFT" } }),
          db.post.count({ where: { kind: "NEWS", status: "DRAFT" } }),
          db.customPage.count({ where: { status: "DRAFT" } }),
        ])
      : Promise.resolve([]),
  ]);
  return { pending, drafts: drafts.reduce((a, b) => a + b, 0) };
}
