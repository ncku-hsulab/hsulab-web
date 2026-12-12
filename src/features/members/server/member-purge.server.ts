import { settleBooking } from "@/features/booking/server/booking.server";
import type { Prisma } from "@/generated/prisma/client.js";
import { releaseImageUses } from "@/features/rich-text/server/content-images.server";
import { deletePhoto, type PhotoKind } from "./media.server";

/**
 * Deleting a member never stops at a relation: everything that only exists for this
 * person goes with them, and shared records drop their link to them.
 *
 * - Bookings they requested are deleted with every participant's calendar entry and
 *   notification; their invitations and events elsewhere are removed.
 * - Publication and post bylines keep the person's name as plain text.
 * - Settings, availability, devices and feeds cascade in the database.
 * - Photos are removed from storage after the transaction commits.
 * - The audit trail stays; it records ids, not foreign keys.
 */

export type MemberCascade = Awaited<ReturnType<typeof memberCascade>>;

export async function memberCascade(tx: Prisma.TransactionClient, id: string) {
  const member = await tx.member.findUnique({
    where: { id },
    include: {
      bookingSettings: { select: { memberId: true } },
      calendarFeed: { select: { memberId: true } },
      _count: {
        select: {
          authorships: true,
          postAuthorships: true,
          availabilityRules: true,
          availabilityExceptions: true,
          requestedBookings: true,
          participations: true,
          notifications: true,
          pushSubscriptions: true,
        },
      },
    },
  });
  if (!member) return null;
  const [events, others] = await Promise.all([
    tx.memberEvent.count({ where: { memberId: id, bookingId: null } }),
    // People who lose a calendar entry because a booking this person requested goes away.
    tx.bookingParticipant.findMany({
      where: { booking: { requesterId: id }, memberId: { not: id } },
      distinct: ["memberId"],
      select: { memberId: true },
    }),
  ]);
  const c = member._count;
  return {
    member: {
      id: member.id,
      version: member.version,
      displayName: member.displayName,
      isListed: member.isListed,
      linked: Boolean(member.centralSubject),
      grouped: Boolean(member.groupId),
    },
    bylines: { publications: c.authorships, posts: c.postAuthorships },
    bookings: { requested: c.requestedBookings, others: others.length },
    participations: c.participations,
    events,
    notifications: c.notifications,
    availability: c.availabilityRules + c.availabilityExceptions + (member.bookingSettings ? 1 : 0),
    devices: c.pushSubscriptions,
    calendarFeed: Boolean(member.calendarFeed),
    photos: [
      ...(member.avatarUpdatedAt ? (["avatar"] as const) : []),
      ...(member.portraitUpdatedAt ? (["portrait"] as const) : []),
    ] satisfies PhotoKind[],
  };
}

/**
 * Removes the member and every row that cannot outlive them. Call inside a serializable
 * transaction with the member locked; delete `photos` with `removePhotos` after commit.
 */
export async function purgeMember(
  tx: Prisma.TransactionClient,
  member: { id: string; version: number; displayName: string },
) {
  const { id } = member;
  const owned = (
    await tx.booking.findMany({ where: { requesterId: id }, select: { id: true } })
  ).map((booking) => booking.id);
  // Recompute active meetings after removing this invitee. Keep past meetings as history.
  const now = new Date();
  const affected = await tx.booking.findMany({
    where: {
      requesterId: { not: id },
      status: { in: ["PENDING", "CONFIRMED"] },
      endsAt: { gt: now },
      participants: { some: { memberId: id, response: { in: ["PENDING", "ACCEPTED"] } } },
    },
  });
  const bookingEvents = { OR: [{ memberId: id }, { bookingId: { in: owned } }] };
  const eventIds = (
    await tx.memberEvent.findMany({ where: bookingEvents, select: { id: true } })
  ).map((event) => event.id);
  // Notifications have no foreign key to their subject: remove those about what goes away.
  await tx.notification.deleteMany({
    where: {
      OR: [
        { recipientId: id },
        { subjectType: "booking", subjectId: { in: owned } },
        { subjectType: "event", subjectId: { in: eventIds } },
        { subjectType: "member", subjectId: id },
      ],
    },
  });
  await tx.notification.updateMany({ where: { actorId: id }, data: { actorId: null } });
  await tx.memberEvent.deleteMany({ where: { id: { in: eventIds } } });
  await tx.bookingParticipant.deleteMany({
    where: { OR: [{ memberId: id }, { bookingId: { in: owned } }] },
  });
  // The member is going away. A cancellation comes from the meeting, with no actor FK.
  for (const booking of affected) await settleBooking(tx, booking, now, "");
  // Invitations they sent into someone else's booking now come from that booking's organizer.
  await tx.$executeRaw`
    UPDATE "BookingParticipant" p SET "invitedById" = b."requesterId"
    FROM "Booking" b WHERE p."bookingId" = b.id AND p."invitedById" = ${id}`;
  await tx.booking.deleteMany({ where: { id: { in: owned } } });
  const byline = { memberId: null, externalName: member.displayName };
  await tx.publicationAuthor.updateMany({ where: { memberId: id }, data: byline });
  await tx.postAuthor.updateMany({ where: { memberId: id }, data: byline });
  const removed = await tx.member.deleteMany({ where: { id, version: member.version } });
  if (removed.count !== 1) return false;
  // Images their biography used start the cleanup countdown unless something else uses them.
  await releaseImageUses(tx, { kind: "member", id });
  return true;
}

/** Best effort: an orphaned object is unreachable once the member row is gone. */
export async function removePhotos(memberId: string, photos: readonly PhotoKind[]) {
  await Promise.allSettled(photos.map((kind) => deletePhoto(memberId, kind)));
}
