import type { Booking, BookingParticipant } from "@/generated/prisma/client.js";

type Invitation = Pick<BookingParticipant, "response" | "expiresAt">;

// Later invitations have independent deadlines. Booking.expiresAt only records the first batch.
export const pendingInvitation = (now: Date) => ({
  response: "PENDING" as const,
  expiresAt: { gt: now },
});

export function waiting(row: Invitation, now: Date) {
  return row.response === "PENDING" && row.expiresAt > now;
}

export function canAnswerInvitation(
  booking: Pick<Booking, "status" | "startsAt">,
  invitation: Invitation,
  now: Date,
) {
  return (
    (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
    booking.startsAt > now &&
    waiting(invitation, now)
  );
}

export function lastInvitationDeadline(
  booking: Pick<Booking, "expiresAt"> & { participants: Invitation[] },
  now: Date,
) {
  const pending = booking.participants.filter((row) => waiting(row, now));
  return pending.length
    ? new Date(Math.max(...pending.map((row) => row.expiresAt.getTime())))
    : booking.expiresAt;
}
