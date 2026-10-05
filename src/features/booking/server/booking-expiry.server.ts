import { BookingStatus, ParticipantResponse } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";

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
    await tx.notificationOutbox.createMany({
      data: expired.flatMap((row) =>
        [row.memberId, row.requesterId].map((recipientId) => ({
          bookingId: row.bookingId,
          recipientId,
          actorId: row.memberId,
          kind: "EXPIRED" as const,
          dedupeKey: `${row.bookingId}:expired:${row.memberId}:${recipientId}`,
        })),
      ),
    });
    const bookingIds = [...new Set(expired.map((row) => row.bookingId))];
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
