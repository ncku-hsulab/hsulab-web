import { randomUUID } from "node:crypto";
import { newId } from "@/server/ids.server";
import {
  BookingStatus,
  EventStatus,
  ParticipantResponse,
  Prisma,
  type Booking,
} from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import type { TimeRange } from "@/features/booking/lib/booking-availability";
import type { BookingCategory } from "@/features/booking/lib/booking-categories";
import { isTimeZone } from "@/features/booking/lib/zoned-time";
import { notify, retireSubject } from "@/features/notifications/server/notify.server";
import { calendarChanged } from "./calendar-changed.server";
import type { Topic } from "@/features/notifications/lib/topic";
import { bookingTopics, type BookingNotificationData } from "./booking-topics";
import { busyRanges } from "./calendar-time.server";

// Public directory visibility does not exclude linked members from internal bookings.
export const bookableMemberWhere = {
  OR: [{ isListed: true }, { centralIssuer: { not: null }, centralSubject: { not: null } }],
} satisfies Prisma.MemberWhereInput;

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
  category?: BookingCategory;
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
    booking.category === (input.category ?? "MEETING") &&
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
/**
 * Any free time may be requested, inside working hours or not (approved 2026-10-08): it only
 * must not overlap anyone's busy time, and invitees must not have paused bookings.
 */
async function assertFree(tx: Tx, memberIds: string[], slot: TimeRange) {
  if ((await busyRanges(tx, memberIds, slot)).length) throw new BookingError("CONFLICT");
}
async function assertAccepting(tx: Tx, memberIds: string[]) {
  const paused = await tx.bookingSettings.count({
    where: { memberId: { in: memberIds }, accepting: false },
  });
  if (paused) throw new BookingError("CONFLICT");
}
async function assertParticipantsAvailable(tx: Tx, input: RequestBookingInput) {
  const slot = { startsAt: input.startsAt, endsAt: input.endsAt };
  await assertAccepting(tx, input.participantIds);
  await assertFree(tx, [...input.participantIds, input.requesterId], slot);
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
      await assertParticipantsAvailable(tx, { ...input, participantIds });

      const id = newId();
      const booking = await tx.booking.create({
        data: {
          id,
          requestKey: input.requestKey,
          requesterId: input.requesterId,
          category: input.category ?? "MEETING",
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
      await notifyBooking(tx, booking, participantIds, bookingTopics.requested, input.requesterId);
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
    await cancelEvents(tx, { bookingId: booking.id });
    await notifyBooking(tx, booking, [booking.requesterId], bookingTopics.canceled, actorId);
  }
  return status;
}

/** Cancels calendar entries; their reminders leave the inbox and are not sent late. */
async function cancelEvents(tx: Tx, where: Prisma.MemberEventWhereInput) {
  const scope = { ...where, status: EventStatus.CONFIRMED };
  const events = await tx.memberEvent.findMany({ where: scope, select: { id: true } });
  if (!events.length) return;
  await tx.memberEvent.updateMany({ where: scope, data: { status: EventStatus.CANCELED } });
  await retireSubject(tx, { type: "event", ids: events.map((event) => event.id) });
}

/**
 * Booking notifications, in the transaction that changed the booking. The stored key is
 * `${booking}:${key}:${recipient}`; an empty actor (the meeting itself) excludes nobody.
 */
async function notifyBooking(
  tx: Tx,
  booking: Booking,
  recipients: string[],
  topic: Topic<BookingNotificationData>,
  actorId: string,
  key = topic.key.slice("booking.".length),
  response?: BookingNotificationData["response"],
) {
  const involved = await tx.bookingParticipant.findMany({
    where: { bookingId: booking.id },
    select: { memberId: true },
  });
  await calendarChanged(
    tx,
    [booking.requesterId, actorId, ...involved.map((row) => row.memberId)],
    booking.id,
  );
  await notify(tx, topic, {
    recipients,
    subject: { type: "booking", id: booking.id },
    actorId: actorId || null,
    data: {
      title: booking.purpose,
      startsAt: booking.startsAt.toISOString(),
      endsAt: booking.endsAt.toISOString(),
      location: booking.location,
      organizerId: booking.requesterId,
      ...(response ? { response } : {}),
    },
    dedupeKey: `${booking.id}:${key}`,
    // 動態 shows a booking's news until the meeting ends.
    activeUntil: booking.endsAt,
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
    await assertFree(tx, [input.memberId], slot);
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
      await notifyBooking(tx, booking, [booking.requesterId], bookingTopics.confirmed, "");
      await notifyBooking(tx, booking, [input.memberId], bookingTopics.confirmed, "");
    } else {
      await notifyBooking(tx, booking, [input.memberId], bookingTopics.confirmed, "");
      await notifyBooking(
        tx,
        booking,
        [booking.requesterId],
        bookingTopics.responded,
        input.memberId,
        `accepted:${input.memberId}`,
        "accepted",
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
    await notifyBooking(
      tx,
      booking,
      [booking.requesterId],
      bookingTopics.declined,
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
    await notifyBooking(
      tx,
      booking,
      invited.map((row) => row.memberId),
      bookingTopics.withdrawn,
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
      await cancelEvents(tx, { bookingId: booking.id });
      const others = await tx.bookingParticipant.findMany({
        where: {
          bookingId: booking.id,
          response: { in: [ParticipantResponse.ACCEPTED, ParticipantResponse.PENDING] },
        },
        select: { memberId: true },
      });
      await notifyBooking(
        tx,
        booking,
        others.map((row) => row.memberId),
        bookingTopics.canceled,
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
    await cancelEvents(tx, { bookingId: booking.id, memberId: input.memberId });
    const status = await settle(tx, booking, now, input.memberId);
    if (status !== BookingStatus.CANCELED)
      await notifyBooking(
        tx,
        booking,
        [booking.requesterId],
        bookingTopics.responded,
        input.memberId,
        `left:${input.memberId}`,
        "left",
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
    const members = await tx.member.count({ where: { ...bookableMemberWhere, id: { in: fresh } } });
    if (members !== fresh.length) throw new BookingError("NOT_FOUND");
    const slot = { startsAt: booking.startsAt, endsAt: booking.endsAt };
    await assertAccepting(tx, fresh);
    await assertFree(tx, fresh, slot);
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
    await notifyBooking(tx, booking, fresh, bookingTopics.requested, input.memberId);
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
    category: booking.category,
    purpose: booking.purpose,
    location: booking.location,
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
    endsAt: booking.endsAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  }));
}
