import { BookingStatus, ParticipantResponse } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { notify } from "@/features/notifications/server/notify.server";
import { calendarChanged } from "./calendar-changed.server";
import { bookingTopics } from "./booking-topics";

/**
 * Milliseconds (database time) until the next pending invitation runs out, 0 when one already
 * has, or null when none is pending. The worker sleeps until then instead of polling.
 */
export async function msUntilNextExpiry(): Promise<number | null> {
  const [row] = await websiteDb().$queryRaw<{ ms: number | null }[]>`
    SELECT (EXTRACT(EPOCH FROM min(p."expiresAt") - CURRENT_TIMESTAMP) * 1000)::float8 AS ms
    FROM "BookingParticipant" p JOIN "Booking" b ON b.id = p."bookingId"
    WHERE p.response = 'PENDING' AND b.status IN ('PENDING', 'CONFIRMED')`;
  const ms = row?.ms;
  return typeof ms === "number" && Number.isFinite(ms) ? Math.max(0, ms) : null;
}

// Trusted maintenance worker only; never expire bookings as a side effect of GET.
// Each pending invitation expires on its own deadline; a request nobody accepted then
// ends as EXPIRED (or DECLINED if everyone else said no). Confirmed meetings stay on.
export async function expireBookings() {
  return websiteDb().$transaction(async (tx) => {
    // Database time and row locks arbitrate against accepts and other workers.
    const expired = await tx.$queryRaw<
      { id: string; bookingId: string; memberId: string; requesterId: string }[]
    >`
      WITH due AS (
        SELECT p.id FROM "BookingParticipant" p
        JOIN "Booking" b ON b.id = p."bookingId"
        WHERE p.response = 'PENDING' AND p."expiresAt" <= CURRENT_TIMESTAMP
          AND b.status IN ('PENDING', 'CONFIRMED')
        ORDER BY p."expiresAt", p.id LIMIT 50 FOR UPDATE OF p SKIP LOCKED
      )
      UPDATE "BookingParticipant" p SET response = 'EXPIRED'
      FROM due, "Booking" b
      WHERE p.id = due.id AND b.id = p."bookingId" AND p.response = 'PENDING'
      RETURNING p.id, p."bookingId", p."memberId", b."requesterId"
    `;
    if (!expired.length) return 0;
    const bookingIds = [...new Set(expired.map((row) => row.bookingId))];
    const bookings = await tx.booking.findMany({ where: { id: { in: bookingIds } } });
    for (const row of expired) {
      const booking = bookings.find((item) => item.id === row.bookingId)!;
      // The invitee and the organizer both hear of it; the invitee who did not answer is
      // named, but running out of time was not their own action.
      await notify(tx, bookingTopics.expired, {
        recipients: [row.memberId, row.requesterId],
        subject: { type: "booking", id: row.bookingId },
        actorId: row.memberId,
        includeActor: true,
        data: {
          title: booking.purpose,
          startsAt: booking.startsAt.toISOString(),
          endsAt: booking.endsAt.toISOString(),
          location: booking.location,
          organizerId: booking.requesterId,
        },
        dedupeKey: `${row.bookingId}:expired:${row.memberId}`,
        activeUntil: booking.endsAt,
      });
    }
    await calendarChanged(
      tx,
      expired.flatMap((row) => [row.memberId, row.requesterId]),
    );
    for (const bookingId of bookingIds) {
      const participants = await tx.bookingParticipant.findMany({ where: { bookingId } });
      const open = participants.some(
        (row) =>
          row.response === ParticipantResponse.ACCEPTED ||
          row.response === ParticipantResponse.PENDING,
      );
      if (open) continue;
      const status = participants.some((row) => row.response === ParticipantResponse.DECLINED)
        ? BookingStatus.DECLINED
        : BookingStatus.EXPIRED;
      await tx.booking.updateMany({
        where: { id: bookingId, status: BookingStatus.PENDING },
        data: { status, sequence: { increment: 1 } },
      });
    }
    return expired.length;
  });
}
