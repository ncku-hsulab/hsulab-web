import { websiteDb } from "@/server/db.server";
import type { SetupFacts } from "@/features/getting-started/lib/plan";

const hasText = (...values: (string | null)[]) =>
  values.some((value) =>
    (value ?? "")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim(),
  );

/**
 * The account side of 開始使用: a 大頭貼, an introduction, and whether a calendar app has
 * fetched the subscription. Read from existing fields; nothing is stored for the flow.
 */
export async function readSetupFacts(memberId: string): Promise<SetupFacts> {
  const member = await websiteDb().member.findUnique({
    where: { id: memberId },
    select: {
      avatarUpdatedAt: true,
      bio: true,
      bioHtml: true,
      bioEn: true,
      bioHtmlEn: true,
      calendarFeed: { select: { lastReadAt: true } },
    },
  });
  if (!member) return { photo: false, bio: false, calendar: false };
  return {
    photo: member.avatarUpdatedAt !== null,
    bio: Boolean(hasText(member.bio, member.bioHtml, member.bioEn, member.bioHtmlEn)),
    calendar: Boolean(member.calendarFeed?.lastReadAt),
  };
}
