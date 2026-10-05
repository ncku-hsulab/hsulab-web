import { randomUUID } from "node:crypto";
import {
  BookingNotificationKind,
  BookingStatus,
  EventStatus,
  ParticipantResponse,
  Prisma,
  type Booking,
} from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { fitsWithin } from "@/features/booking/lib/booking-availability";
import { icsCalendar } from "@/features/booking/lib/ics";
import { isTimeZone } from "@/features/booking/lib/zoned-time";
import { bookableByMember, busyRanges } from "./calendar-time.server";

// These functions are for trusted server callers only. The caller must authenticate and
// authorize every supplied Member ID before calling them; this module is not an HTTP API.
export class BookingError extends Error {
  constructor(
    public readonly code:
      | "INVALID"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "CONFLICT"
      | "STALE"
      | "RATE_LIMIT"
      | "UNAVAILABLE",
  ) {
    super(code);
    this.name = "BookingError";
  }
}

export const maxParticipants = 8;
type Window = { startsAt: Date; endsAt: Date; timeZone: string };
type Tx = Prisma.TransactionClient;

export function assertWindow({ startsAt, endsAt, timeZone }: Window): void {
  if (
    !(startsAt instanceof Date) ||
    !(endsAt instanceof Date) ||
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    startsAt >= endsAt ||
    !isTimeZone(timeZone)
  )
    throw new BookingError("INVALID");
}

export function assertMemberId(memberId: string): void {
  if (typeof memberId !== "string" || !memberId.trim()) throw new BookingError("INVALID");
}

function hasCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function isWriteConflict(error: unknown): boolean {
  return (
    hasCode(error, "P2034") ||
    (error instanceof Error &&
      error.name === "DriverAdapterError" &&
      typeof error.cause === "object" &&
      error.cause !== null &&
      "kind" in error.cause &&
      error.cause.kind === "TransactionWriteConflict")
  );
}

export function isEventOverlap(error: unknown): boolean {
  return error instanceof Error && error.message.includes("MemberEvent_no_overlap");
}

/** Serializable transaction, retried on write conflicts; overlaps become CONFLICT. */
export async function serializable<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await websiteDb().$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (isWriteConflict(error) || (error instanceof BookingError && error.code === "STALE")) {
        if (attempt < 3) continue;
        throw new BookingError("CONFLICT");
      }
      if (isEventOverlap(error)) throw new BookingError("CONFLICT");
      throw error;
    }
  }
  throw new BookingError("CONFLICT");
}

export type RequestBookingInput = Window & {
  requesterId: string;
  participantIds: string[];
  expiresAt: Date;
  requestKey: string;
  purpose: string;
  location?: string | null;
  url?: string | null;
  notes?: string | null;
};

const clean = (value: string | null | undefined) => value?.trim() || null;

async function sameRequest(tx: Tx, booking: Booking, input: RequestBookingInput) {
  const participants = await tx.bookingParticipant.findMany({
    where: { bookingId: booking.id, invitedById: booking.requesterId },
    select: { memberId: true },
  });
  const original = new Set(participants.map((row) => row.memberId));
  return (
    booking.requesterId === input.requesterId &&
    input.participantIds.length === original.size &&
    input.participantIds.every((id) => original.has(id)) &&
    booking.startsAt.getTime() === input.startsAt.getTime() &&
    booking.endsAt.getTime() === input.endsAt.getTime() &&
    booking.timeZone === input.timeZone &&
    booking.purpose === input.purpose.trim() &&
    booking.location === clean(input.location)
  );
}

function assertSafeUrl(url: string | null | undefined) {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password)
      throw new Error();
  } catch {
    throw new BookingError("INVALID");
  }
}

/** Every invitee (and the organizer) must be free and bookable for the whole slot. */
async function assertParticipantsAvailable(tx: Tx, input: RequestBookingInput, now: Date) {
  const slot = { startsAt: input.startsAt, endsAt: input.endsAt };
  const open = await bookableByMember(tx, input.participantIds, slot, now);
  for (const memberId of input.participantIds)
    if (!fitsWithin(open.get(memberId) ?? [], slot)) throw new BookingError("CONFLICT");
  const own = await busyRanges(tx, [input.requesterId], slot);
  if (own.length) throw new BookingError("CONFLICT");
}

export async function requestBooking(input: RequestBookingInput): Promise<Booking> {
  assertMemberId(input.requesterId);
  assertWindow(input);
  const participantIds = [...new Set(input.participantIds)];
  if (
    !participantIds.length ||
    participantIds.length > maxParticipants ||
    participantIds.length !== input.participantIds.length ||
    participantIds.includes(input.requesterId) ||
    !(input.expiresAt instanceof Date) ||
    !Number.isFinite(input.expiresAt.getTime()) ||
    input.expiresAt >= input.startsAt ||
    typeof input.requestKey !== "string" ||
    input.requestKey.trim().length < 16 ||
    input.requestKey.length > 128 ||
    !input.purpose.trim() ||
    input.purpose.length > 200 ||
    (input.location?.length ?? 0) > 300 ||
    (input.url?.length ?? 0) > 2000 ||
    (input.notes?.length ?? 0) > 4000
  )
    throw new BookingError("INVALID");
  participantIds.forEach(assertMemberId);
  assertSafeUrl(input.url);

  const create = (tx: Tx) =>
    (async () => {
      const existing = await tx.booking.findUnique({ where: { requestKey: input.requestKey } });
      if (existing) {
        if (!(await sameRequest(tx, existing, input))) throw new BookingError("CONFLICT");
        return existing;
      }
      const now = new Date();
      if (input.startsAt <= now || input.expiresAt <= now) throw new BookingError("INVALID");
      const since = new Date(now.getTime() - 86_400_000);
      // Harassment limits: ten requests a day overall, three to the same person.
      const [total, perMember] = await Promise.all([
        tx.booking.count({ where: { requesterId: input.requesterId, createdAt: { gte: since } } }),
        tx.bookingParticipant.groupBy({
          by: ["memberId"],
          where: {
            memberId: { in: participantIds },
            invitedById: input.requesterId,
            invitedAt: { gte: since },
          },
          _count: { _all: true },
        }),
      ]);
      if (total >= 10 || perMember.some((row) => row._count._all >= 3))
        throw new BookingError("RATE_LIMIT");
      await assertParticipantsAvailable(tx, { ...input, participantIds }, now);

      const id = randomUUID();
      const booking = await tx.booking.create({
        data: {
          id,
          requestKey: input.requestKey,
          requesterId: input.requesterId,
          purpose: input.purpose.trim(),
          location: clean(input.location),
          url: clean(input.url),
          notes: clean(input.notes),
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          timeZone: input.timeZone,
          expiresAt: input.expiresAt,
        },
      });
      await tx.bookingParticipant.createMany({
        data: participantIds.map((memberId) => ({
          bookingId: id,
          memberId,
          invitedById: input.requesterId,
          expiresAt: input.expiresAt,
        })),
      });
      await tx.notificationOutbox.createMany({
        data: participantIds.map((memberId) => ({
          bookingId: id,
          recipientId: memberId,
          actorId: input.requesterId,
          kind: BookingNotificationKind.REQUESTED,
          dedupeKey: `${id}:requested:${memberId}`,
        })),
      });
      return booking;
    })();

  try {
    return await serializable(create);
  } catch (error) {
    if (hasCode(error, "P2002")) {
      const db = websiteDb();
      const existing = await db.booking.findUnique({ where: { requestKey: input.requestKey } });
      if (existing) {
        const same = await db.$transaction((tx) => sameRequest(tx, existing, input));
        if (!same) throw new BookingError("CONFLICT");
        return existing;
      }
    }
    throw error;
  }
}

/**
 * Re-derive the meeting from its participants' answers: confirmed while anyone has
 * accepted (the organizer then holds an event), otherwise declined, expired or — after
 * having been confirmed — canceled. Returns the new status.
 */
async function settle(tx: Tx, booking: Booking, now: Date, actorId: string) {
  const participants = await tx.bookingParticipant.findMany({ where: { bookingId: booking.id } });
  const accepted = participants.filter((row) => row.response === ParticipantResponse.ACCEPTED);
  const pending = participants.filter(
    (row) => row.response === ParticipantResponse.PENDING && row.expiresAt > now,
  );
  let status: BookingStatus = booking.status;
  if (accepted.length) status = BookingStatus.CONFIRMED;
  else if (booking.status === BookingStatus.CONFIRMED) status = BookingStatus.CANCELED;
  else if (!pending.length)
    status = participants.some((row) => row.response === ParticipantResponse.DECLINED)
      ? BookingStatus.DECLINED
      : BookingStatus.EXPIRED;
  if (status === booking.status) return status;

  const changed = await tx.booking.updateMany({
    where: { id: booking.id, status: booking.status },
    data: {
      status,
      sequence: { increment: 1 },
      ...(status === BookingStatus.CONFIRMED ? { confirmedAt: now } : {}),
      ...(status === BookingStatus.CANCELED ? { canceledAt: now } : {}),
    },
  });
  if (changed.count !== 1) throw new BookingError("STALE");
  if (status === BookingStatus.CONFIRMED) {
    // The organizer joins the calendar once the meeting is on.
    await tx.memberEvent.create({
      data: {
        memberId: booking.requesterId,
        bookingId: booking.id,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        timeZone: booking.timeZone,
        icsUid: randomUUID(),
      },
    });
  }
  if (status === BookingStatus.CANCELED) {
    await tx.memberEvent.updateMany({
      where: { bookingId: booking.id, status: EventStatus.CONFIRMED },
      data: { status: EventStatus.CANCELED },
    });
    await notify(tx, booking, [booking.requesterId], BookingNotificationKind.CANCELED, actorId);
  }
  return status;
}

async function notify(
  tx: Tx,
  booking: Booking,
  recipients: string[],
  kind: BookingNotificationKind,
  actorId: string,
  key = kind.toLowerCase(),
) {
  const unique = [...new Set(recipients)].filter((id) => id !== actorId);
  if (!unique.length) return;
  await tx.notificationOutbox.createMany({
    data: unique.map((recipientId) => ({
      bookingId: booking.id,
      recipientId,
      actorId,
      kind,
      dedupeKey: `${booking.id}:${key}:${recipientId}`,
    })),
    skipDuplicates: true,
  });
}

/** An invitee accepts: their event is created and the meeting is (or stays) confirmed. */
export async function acceptBooking(input: { bookingId: string; memberId: string }) {
  assertMemberId(input.memberId);
  if (!input.bookingId) throw new BookingError("INVALID");
  return serializable(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new BookingError("NOT_FOUND");
    const me = await tx.bookingParticipant.findUnique({
      where: { bookingId_memberId: { bookingId: booking.id, memberId: input.memberId } },
    });
    if (!me) throw new BookingError("FORBIDDEN");
    if (me.response === ParticipantResponse.ACCEPTED) return booking;
    const now = new Date();
    if (
      me.response !== ParticipantResponse.PENDING ||
      me.expiresAt <= now ||
      booking.startsAt <= now ||
      (booking.status !== BookingStatus.PENDING && booking.status !== BookingStatus.CONFIRMED)
    )
      throw new BookingError("CONFLICT");
    const slot = { startsAt: booking.startsAt, endsAt: booking.endsAt };
    const open = await bookableByMember(tx, [input.memberId], slot, now, { forAcceptance: true });
    if (!fitsWithin(open.get(input.memberId) ?? [], slot)) throw new BookingError("CONFLICT");
    // The first acceptance also puts the meeting in the organizer's calendar: they must
    // still be free (overlapping meetings are caught by the database constraint).
    if (
      booking.status === BookingStatus.PENDING &&
      (await busyRanges(tx, [booking.requesterId], slot)).length
    )
      throw new BookingError("CONFLICT");

    const changed = await tx.bookingParticipant.updateMany({
      where: { id: me.id, response: ParticipantResponse.PENDING },
      data: { response: ParticipantResponse.ACCEPTED, respondedAt: now },
    });
    if (changed.count !== 1) throw new BookingError("STALE");
    await tx.memberEvent.create({
      data: {
        memberId: input.memberId,
        bookingId: booking.id,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        timeZone: booking.timeZone,
        icsUid: randomUUID(),
      },
    });
    const wasPending = booking.status === BookingStatus.PENDING;
    await settle(tx, booking, now, input.memberId);
    if (wasPending) {
      // First acceptance: the meeting is on for the organizer and this invitee.
      await notify(tx, booking, [booking.requesterId], BookingNotificationKind.CONFIRMED, "");
      await notify(tx, booking, [input.memberId], BookingNotificationKind.CONFIRMED, "");
    } else {
      await notify(tx, booking, [input.memberId], BookingNotificationKind.CONFIRMED, "");
      await notify(
        tx,
        booking,
        [booking.requesterId],
        BookingNotificationKind.RESPONDED,
        input.memberId,
        `accepted:${input.memberId}`,
      );
    }
    return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
  });
}

/** An invitee declines a pending invitation. */
export async function declineBooking(input: { bookingId: string; memberId: string }) {
  assertMemberId(input.memberId);
  if (!input.bookingId) throw new BookingError("INVALID");
  return serializable(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new BookingError("NOT_FOUND");
    const me = await tx.bookingParticipant.findUnique({
      where: { bookingId_memberId: { bookingId: booking.id, memberId: input.memberId } },
    });
    if (!me) throw new BookingError("FORBIDDEN");
    if (me.response === ParticipantResponse.DECLINED) return booking;
    const now = new Date();
    if (
      me.response !== ParticipantResponse.PENDING ||
      me.expiresAt <= now ||
      (booking.status !== BookingStatus.PENDING && booking.status !== BookingStatus.CONFIRMED)
    )
      throw new BookingError("CONFLICT");
    await tx.bookingParticipant.update({
      where: { id: me.id },
      data: { response: ParticipantResponse.DECLINED, respondedAt: now },
    });
    await settle(tx, booking, now, input.memberId);
    await notify(
      tx,
      booking,
      [booking.requesterId],
      BookingNotificationKind.DECLINED,
      input.memberId,
      `declined:${input.memberId}`,
    );
    return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
  });
}

/** The organizer takes back a request nobody has accepted yet. */
export async function withdrawBooking(input: { bookingId: string; memberId: string }) {
  assertMemberId(input.memberId);
  if (!input.bookingId) throw new BookingError("INVALID");
  return serializable(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new BookingError("NOT_FOUND");
    if (booking.requesterId !== input.memberId) throw new BookingError("FORBIDDEN");
    if (booking.status === BookingStatus.WITHDRAWN) return booking;
    if (booking.status !== BookingStatus.PENDING || booking.expiresAt <= new Date())
      throw new BookingError("CONFLICT");
    const changed = await tx.booking.updateMany({
      where: { id: booking.id, status: BookingStatus.PENDING },
      data: { status: BookingStatus.WITHDRAWN, sequence: { increment: 1 } },
    });
    if (changed.count !== 1) throw new BookingError("STALE");
    const invited = await tx.bookingParticipant.findMany({
      where: { bookingId: booking.id, response: ParticipantResponse.PENDING },
      select: { memberId: true },
    });
    await notify(
      tx,
      booking,
      invited.map((row) => row.memberId),
      BookingNotificationKind.WITHDRAWN,
      input.memberId,
    );
    return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
  });
}

/**
 * After confirmation: the organizer cancels the whole meeting; an invitee who accepted
 * leaves it (and the meeting is canceled if nobody else accepted).
 */
export async function cancelBooking(input: { bookingId: string; memberId: string }) {
  assertMemberId(input.memberId);
  if (!input.bookingId) throw new BookingError("INVALID");
  return serializable(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new BookingError("NOT_FOUND");
    const now = new Date();
    if (booking.requesterId === input.memberId) {
      if (booking.status === BookingStatus.CANCELED) return booking;
      if (booking.status !== BookingStatus.CONFIRMED) throw new BookingError("CONFLICT");
      const changed = await tx.booking.updateMany({
        where: { id: booking.id, status: BookingStatus.CONFIRMED },
        data: { status: BookingStatus.CANCELED, canceledAt: now, sequence: { increment: 1 } },
      });
      if (changed.count !== 1) throw new BookingError("STALE");
      await tx.memberEvent.updateMany({
        where: { bookingId: booking.id, status: EventStatus.CONFIRMED },
        data: { status: EventStatus.CANCELED },
      });
      const others = await tx.bookingParticipant.findMany({
        where: {
          bookingId: booking.id,
          response: { in: [ParticipantResponse.ACCEPTED, ParticipantResponse.PENDING] },
        },
        select: { memberId: true },
      });
      await notify(
        tx,
        booking,
        others.map((row) => row.memberId),
        BookingNotificationKind.CANCELED,
        input.memberId,
      );
      return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    }
    const me = await tx.bookingParticipant.findUnique({
      where: { bookingId_memberId: { bookingId: booking.id, memberId: input.memberId } },
    });
    if (!me) throw new BookingError("FORBIDDEN");
    if (booking.status === BookingStatus.CANCELED || me.response === ParticipantResponse.DECLINED)
      return booking;
    if (booking.status !== BookingStatus.CONFIRMED || me.response !== ParticipantResponse.ACCEPTED)
      throw new BookingError("CONFLICT");
    await tx.bookingParticipant.update({
      where: { id: me.id },
      data: { response: ParticipantResponse.DECLINED, respondedAt: now },
    });
    await tx.memberEvent.updateMany({
      where: { bookingId: booking.id, memberId: input.memberId, status: EventStatus.CONFIRMED },
      data: { status: EventStatus.CANCELED },
    });
    const status = await settle(tx, booking, now, input.memberId);
    if (status !== BookingStatus.CANCELED)
      await notify(
        tx,
        booking,
        [booking.requesterId],
        BookingNotificationKind.RESPONDED,
        input.memberId,
        `left:${input.memberId}`,
      );
    return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
  });
}

/** The organizer invites more people to a meeting that has not started. */
export async function inviteToBooking(input: {
  bookingId: string;
  memberId: string;
  participantIds: string[];
}) {
  assertMemberId(input.memberId);
  const ids = [...new Set(input.participantIds)];
  if (!input.bookingId || !ids.length || ids.length > maxParticipants)
    throw new BookingError("INVALID");
  ids.forEach(assertMemberId);
  return serializable(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new BookingError("NOT_FOUND");
    if (booking.requesterId !== input.memberId) throw new BookingError("FORBIDDEN");
    const now = new Date();
    if (
      (booking.status !== BookingStatus.PENDING && booking.status !== BookingStatus.CONFIRMED) ||
      booking.startsAt <= now ||
      ids.includes(booking.requesterId)
    )
      throw new BookingError("CONFLICT");
    const existing = await tx.bookingParticipant.findMany({
      where: { bookingId: booking.id },
      select: { memberId: true },
    });
    const fresh = ids.filter((id) => !existing.some((row) => row.memberId === id));
    if (existing.length + fresh.length > maxParticipants) throw new BookingError("INVALID");
    if (!fresh.length) return booking;
    const members = await tx.member.count({ where: { id: { in: fresh }, isListed: true } });
    if (members !== fresh.length) throw new BookingError("NOT_FOUND");
    const slot = { startsAt: booking.startsAt, endsAt: booking.endsAt };
    const open = await bookableByMember(tx, fresh, slot, now, { forAcceptance: true });
    for (const memberId of fresh)
      if (!fitsWithin(open.get(memberId) ?? [], slot)) throw new BookingError("CONFLICT");
    // Later invitees get a day (or until 30 minutes before) to answer.
    const expiresAt = new Date(
      Math.min(now.getTime() + 86_400_000, booking.startsAt.getTime() - 1_800_000),
    );
    if (expiresAt <= now) throw new BookingError("CONFLICT");
    await tx.bookingParticipant.createMany({
      data: fresh.map((memberId) => ({
        bookingId: booking.id,
        memberId,
        invitedById: input.memberId,
        expiresAt,
      })),
    });
    await notify(tx, booking, fresh, BookingNotificationKind.REQUESTED, input.memberId);
    return booking;
  });
}

export type HistoryStatus = BookingStatus | "EXPIRED" | "ENDED";

export async function listBookingHistory(memberId: string, now: Date) {
  assertMemberId(memberId);
  const bookings = await websiteDb().booking.findMany({
    where: {
      OR: [{ requesterId: memberId }, { participants: { some: { memberId } } }],
      AND: [
        {
          OR: [
            {
              status: {
                in: [
                  BookingStatus.WITHDRAWN,
                  BookingStatus.DECLINED,
                  BookingStatus.CANCELED,
                  BookingStatus.EXPIRED,
                ],
              },
            },
            { status: BookingStatus.PENDING, expiresAt: { lte: now } },
            { status: BookingStatus.CONFIRMED, endsAt: { lt: now } },
          ],
        },
      ],
    },
    orderBy: { updatedAt: "desc" },
    take: 20,
    include: {
      requester: { select: { displayName: true } },
      participants: { include: { member: { select: { displayName: true } } } },
    },
  });
  return bookings.map((booking) => ({
    id: booking.id,
    purpose: booking.purpose,
    otherMember:
      booking.requesterId === memberId
        ? booking.participants.map((row) => row.member.displayName).join("、")
        : booking.requester.displayName,
    status: (booking.status === BookingStatus.PENDING
      ? "EXPIRED"
      : booking.status === BookingStatus.CONFIRMED
        ? "ENDED"
        : booking.status) as HistoryStatus,
    startsAt: booking.startsAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  }));
}

/** A confirmed meeting as a calendar file, for its organizer and accepted invitees only. */
export async function getBookingIcs(input: { bookingId: string; memberId: string }) {
  assertMemberId(input.memberId);
  if (!input.bookingId) throw new BookingError("INVALID");
  const booking = await websiteDb().booking.findUnique({
    where: { id: input.bookingId },
    include: { participants: { where: { memberId: input.memberId } } },
  });
  if (!booking) throw new BookingError("NOT_FOUND");
  const mine =
    booking.requesterId === input.memberId ||
    booking.participants.some((row) => row.response === ParticipantResponse.ACCEPTED);
  if (!mine) throw new BookingError("NOT_FOUND");
  if (booking.status !== BookingStatus.CONFIRMED || !booking.confirmedAt)
    throw new BookingError("CONFLICT");
  return icsCalendar([
    {
      uid: `urn:uuid:${booking.icsUid}`,
      sequence: booking.sequence,
      stamp: booking.updatedAt,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      timeZone: booking.timeZone,
      allDay: false,
      title: booking.purpose,
      location: booking.location,
      url: booking.url,
      notes: booking.notes,
      status: "CONFIRMED",
      busy: true,
    },
  ]);
}
