import { subtractRanges, type TimeRange } from "@/features/booking/lib/booking-availability";
import { websiteDb } from "@/server/db.server";
import { bookableByMember, busyRanges } from "./calendar-time.server";

/**
 * Members the viewer can book, with their bookable times in the window. Only anonymous
 * time ranges leave the server, never another member's event titles. Trusted callers
 * must authorize the viewer and bound the window.
 */
export async function listBookableRecipients(
  viewerId: string,
  now: Date,
  window: TimeRange = { startsAt: now, endsAt: new Date(now.getTime() + 7 * 86_400_000) },
) {
  const db = websiteDb();
  const recipients = await db.member.findMany({
    where: { id: { not: viewerId }, isListed: true },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: {
      id: true,
      displayName: true,
      title: true,
      avatarUpdatedAt: true,
      bookingSettings: { select: { accepting: true, durations: true } },
    },
    take: 100,
  });
  const ids = recipients.map((recipient) => recipient.id);
  const padded = {
    startsAt: new Date(window.startsAt.getTime() - 4 * 3_600_000),
    endsAt: new Date(window.endsAt.getTime() + 4 * 3_600_000),
  };
  const busy = await busyRanges(db, [viewerId, ...ids], padded);
  const open = await bookableByMember(db, ids, window, now, { busy });
  const viewerBusy = busy.filter((range) => range.memberId === viewerId);
  return {
    viewerBusy: viewerBusy.map((range) => ({
      startsAt: range.startsAt.toISOString(),
      endsAt: range.endsAt.toISOString(),
    })),
    recipients: recipients.map((recipient) => ({
      id: recipient.id,
      displayName: recipient.displayName,
      title: recipient.title,
      hasPhoto: Boolean(recipient.avatarUpdatedAt),
      accepting: recipient.bookingSettings?.accepting ?? true,
      durations: recipient.bookingSettings?.durations ?? [30, 60],
      // The viewer attends too: their own busy time is never offered.
      availability: subtractRanges(open.get(recipient.id) ?? [], viewerBusy)
        .filter((range) => range.endsAt.getTime() - range.startsAt.getTime() >= 15 * 60_000)
        .map((range) => ({
          id: `${recipient.id}:${range.startsAt.getTime()}`,
          startsAt: range.startsAt.toISOString(),
          endsAt: range.endsAt.toISOString(),
        })),
    })),
  };
}
