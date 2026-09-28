import { bookableRanges, type TimeRange } from "@/features/booking/lib/booking-availability";
import { websiteDb } from "@/server/db.server";

// Trusted server callers must authorize the viewer and bound the date range.
export async function listBookableRecipients(
  viewerId: string,
  now: Date,
  window: TimeRange = { startsAt: now, endsAt: new Date(now.getTime() + 90 * 86_400_000) },
) {
  const db = websiteDb();
  const recipients = await db.member.findMany({
    where: { id: { not: viewerId }, isListed: true },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: {
      id: true,
      displayName: true,
      title: true,
      availability: {
        // An override in another week still means this member chose restricted hours.
        where: { endsAt: { gt: now } },
        orderBy: { startsAt: "asc" },
        take: 100,
        select: { startsAt: true, endsAt: true },
      },
    },
    take: 100,
  });
  const busyEvents = await db.memberEvent.findMany({
    where: {
      memberId: { in: [viewerId, ...recipients.map((recipient) => recipient.id)] },
      status: "CONFIRMED",
      startsAt: { lt: window.endsAt },
      endsAt: { gt: window.startsAt },
    },
    select: { memberId: true, startsAt: true, endsAt: true },
  });
  const bookableWindow = {
    startsAt: new Date(
      Math.max(
        window.startsAt.getTime(),
        Math.ceil((now.getTime() + 3_600_000) / 900_000) * 900_000,
      ),
    ),
    endsAt: new Date(Math.min(window.endsAt.getTime(), now.getTime() + 90 * 86_400_000)),
  };
  return recipients.map((recipient) => {
    const busy = busyEvents.filter(
      (event) => event.memberId === viewerId || event.memberId === recipient.id,
    );
    return {
      id: recipient.id,
      displayName: recipient.displayName,
      title: recipient.title,
      restrictedHours: recipient.availability.length > 0,
      // Only anonymous times leave the server, never another member's title.
      busy: busy.map((event) => ({
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
      })),
      availability: bookableRanges(bookableWindow, recipient.availability, busy)
        .filter((range) => range.endsAt.getTime() - range.startsAt.getTime() >= 900_000)
        .map((range) => ({
          id: `${recipient.id}:${range.startsAt.getTime()}`,
          startsAt: range.startsAt.toISOString(),
          endsAt: range.endsAt.toISOString(),
        })),
    };
  });
}
