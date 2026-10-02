import { type Booking } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";

// Trusted maintenance worker only; never expire bookings as a side effect of GET.
export async function expireBookings() {
  return websiteDb().$transaction(async (tx) => {
    // Database time and row locks arbitrate against accepts and other workers.
    const bookings = await tx.$queryRaw<Pick<Booking, "id" | "requesterId" | "recipientId">[]>`
      WITH due AS (
        SELECT id FROM "Booking"
        WHERE status = 'PENDING' AND "expiresAt" <= CURRENT_TIMESTAMP
        ORDER BY "expiresAt", id LIMIT 50 FOR UPDATE SKIP LOCKED
      )
      UPDATE "Booking" b SET status = 'EXPIRED', "updatedAt" = CURRENT_TIMESTAMP
      FROM due WHERE b.id = due.id AND b.status = 'PENDING'
        AND b."expiresAt" <= CURRENT_TIMESTAMP
      RETURNING b.id, b."requesterId", b."recipientId"
    `;
    if (bookings.length) {
      await tx.notificationOutbox.createMany({
        data: bookings.flatMap((booking) =>
          [booking.requesterId, booking.recipientId].map((recipientId) => ({
            bookingId: booking.id,
            recipientId,
            kind: "EXPIRED" as const,
            dedupeKey: `${booking.id}:expired:${recipientId}`,
          })),
        ),
      });
    }
    return bookings.length;
  });
}
