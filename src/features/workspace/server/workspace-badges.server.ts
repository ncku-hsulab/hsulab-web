import { websiteDb } from "@/server/db.server";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";

/** Pending booking replies, and drafts the viewer can act on: all for editors, own for members. */
export async function readWorkspaceBadges(memberId: string, level: WebsiteLevel | null) {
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
    hasLevel(level, "editor")
      ? Promise.all([
          db.post.count({ where: { kind: "BLOG", status: "DRAFT" } }),
          db.post.count({ where: { kind: "NEWS", status: "DRAFT" } }),
          db.customPage.count({ where: { status: "DRAFT" } }),
        ])
      : level === "member"
        ? db.post
            .count({ where: { kind: "BLOG", status: "DRAFT", authors: { some: { memberId } } } })
            .then((count) => [count])
        : Promise.resolve([]),
  ]);
  return { pending, drafts: drafts.reduce((a, b) => a + b, 0) };
}
