import { subtractRanges, type TimeRange } from "@/features/booking/lib/booking-availability";
import { bookableMemberWhere } from "./booking.server";
import { websiteDb } from "@/server/db.server";
import { bookableByMember, eventOccurrences } from "./calendar-time.server";

/** Members the viewer can invite. Trusted callers must authorize the viewer. */
export async function listBookableRecipients(viewerId: string) {
  const recipients = await websiteDb().member.findMany({
    where: { ...bookableMemberWhere, id: { not: viewerId } },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: {
      id: true,
      displayName: true,
      title: true,
      avatarUpdatedAt: true,
      bookingSettings: { select: { accepting: true } },
    },
    take: 100,
  });
  return {
    recipients: recipients.map((recipient) => ({
      id: recipient.id,
      displayName: recipient.displayName,
      title: recipient.title,
      hasPhoto: Boolean(recipient.avatarUpdatedAt),
      accepting: recipient.bookingSettings?.accepting ?? true,
    })),
  };
}

/**
 * Other members' calendars for arranging a meeting (approved 2026-10-08): public events
 * with title and location, private ones only as busy time; events shown as free are left
 * out. Notes and links never leave the server. `outside` is the time outside each person's
 * working hours, shown as a hint only. Trusted callers authorize the viewer, cap the number
 * of people and bound the window.
 */
export async function peopleCalendars(viewerId: string, memberIds: string[], window: TimeRange) {
  const db = websiteDb();
  const ids = [...new Set(memberIds)].filter((id) => id !== viewerId);
  const members = await db.member.findMany({
    where: { ...bookableMemberWhere, id: { in: ids } },
    select: {
      id: true,
      displayName: true,
      avatarUpdatedAt: true,
      bookingSettings: { select: { accepting: true } },
    },
  });
  const listed = members.map((member) => member.id);
  const [found, working] = await Promise.all([
    eventOccurrences(
      db,
      { memberId: { in: listed }, OR: [{ bookingId: { not: null } }, { showAs: "BUSY" }] },
      window,
    ),
    bookableByMember(db, listed, window),
  ]);
  return members.map((member) => ({
    id: member.id,
    displayName: member.displayName,
    hasPhoto: Boolean(member.avatarUpdatedAt),
    accepting: member.bookingSettings?.accepting ?? true,
    events: found
      .filter(({ event }) => event.memberId === member.id)
      .map(({ event, startsAt, endsAt }) => ({
        key: `${member.id}:${event.id}:${startsAt.getTime()}`,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        allDay: event.allDay,
        title: event.isPublic ? (event.title ?? (event.bookingId ? "會議" : "行程")) : null,
        location: event.isPublic ? event.location : null,
      })),
    // Working time minus busy, so the rest is "outside hours" (busy is drawn on top anyway).
    outside: subtractRanges([window], working.get(member.id) ?? []).map((range) => ({
      startsAt: range.startsAt.toISOString(),
      endsAt: range.endsAt.toISOString(),
    })),
  }));
}
