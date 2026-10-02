import { randomUUID } from "node:crypto";
import {
  BookingNotificationKind,
  BookingStatus,
  EventStatus,
  Prisma,
  type Booking,
} from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { bookableRanges } from "@/features/booking/lib/booking-availability";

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

type Window = { startsAt: Date; endsAt: Date; timeZone: string };

function assertWindow({ startsAt, endsAt, timeZone }: Window): void {
  if (
    !(startsAt instanceof Date) ||
    !(endsAt instanceof Date) ||
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    startsAt >= endsAt ||
    !timeZone ||
    timeZone.length > 100
  ) {
    throw new BookingError("INVALID");
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    throw new BookingError("INVALID");
  }
}

function assertMemberId(memberId: string): void {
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

function isEventOverlap(error: unknown): boolean {
  return error instanceof Error && error.message.includes("MemberEvent_no_overlap");
}

async function serializable<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (isWriteConflict(error) || (error instanceof BookingError && error.code === "STALE")) {
        if (attempt < 3) continue;
        throw new BookingError("CONFLICT");
      }
      throw error;
    }
  }
  throw new BookingError("CONFLICT");
}

function sameRequest(booking: Booking, input: RequestBookingInput): boolean {
  return (
    booking.requesterId === input.requesterId &&
    booking.recipientId === input.recipientId &&
    booking.startsAt.getTime() === input.startsAt.getTime() &&
    booking.endsAt.getTime() === input.endsAt.getTime() &&
    booking.timeZone === input.timeZone &&
    booking.purpose === input.purpose.trim() &&
    booking.location === (input.location?.trim() || null)
  );
}

export type RequestBookingInput = Window & {
  requesterId: string;
  recipientId: string;
  expiresAt: Date;
  requestKey: string;
  purpose: string;
  location?: string;
};

async function assertAvailable(tx: Prisma.TransactionClient, memberId: string, window: Window) {
  const overrides = await tx.memberAvailability.findMany({
    where: { memberId, endsAt: { gt: new Date() } },
    select: { startsAt: true, endsAt: true },
  });
  if (
    !bookableRanges(window, overrides, []).some(
      (range) =>
        range.startsAt.getTime() === window.startsAt.getTime() &&
        range.endsAt.getTime() === window.endsAt.getTime(),
    )
  )
    throw new BookingError("CONFLICT");
}

export async function addAvailability(input: Window & { memberId: string }) {
  assertMemberId(input.memberId);
  assertWindow(input);
  return serializable(() =>
    websiteDb().$transaction(
      async (tx) => {
        const open = await tx.memberAvailability.count({
          where: { memberId: input.memberId, endsAt: { gt: new Date() } },
        });
        if (open >= 100) throw new BookingError("RATE_LIMIT");
        const overlap = await tx.memberAvailability.findFirst({
          where: {
            memberId: input.memberId,
            startsAt: { lt: input.endsAt },
            endsAt: { gt: input.startsAt },
          },
          select: { id: true },
        });
        if (overlap) throw new BookingError("CONFLICT");
        return tx.memberAvailability.create({ data: input });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export async function addPersonalEvent(input: Window & { memberId: string; title: string }) {
  assertMemberId(input.memberId);
  assertWindow(input);
  if (
    !input.title.trim() ||
    input.title.length > 200 ||
    input.startsAt <= new Date() ||
    input.endsAt.getTime() - input.startsAt.getTime() > 24 * 3_600_000
  )
    throw new BookingError("INVALID");
  try {
    return await serializable(() =>
      websiteDb().$transaction(
        async (tx) => {
          const count = await tx.memberEvent.count({
            where: {
              memberId: input.memberId,
              status: EventStatus.CONFIRMED,
              endsAt: { gt: new Date() },
            },
          });
          if (count >= 1000) throw new BookingError("RATE_LIMIT");
          return tx.memberEvent.create({ data: { ...input, title: input.title.trim() } });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  } catch (error) {
    if (isEventOverlap(error)) throw new BookingError("CONFLICT");
    throw error;
  }
}

export async function cancelPersonalEvent(input: { memberId: string; eventId: string }) {
  assertMemberId(input.memberId);
  if (!input.eventId) throw new BookingError("INVALID");
  const changed = await websiteDb().memberEvent.updateMany({
    where: {
      id: input.eventId,
      memberId: input.memberId,
      bookingId: null,
      status: EventStatus.CONFIRMED,
    },
    data: { status: EventStatus.CANCELED },
  });
  if (changed.count !== 1) throw new BookingError("NOT_FOUND");
}

export async function requestBooking(input: RequestBookingInput): Promise<Booking> {
  assertMemberId(input.requesterId);
  assertMemberId(input.recipientId);
  assertWindow(input);
  if (
    input.requesterId === input.recipientId ||
    !(input.expiresAt instanceof Date) ||
    !Number.isFinite(input.expiresAt.getTime()) ||
    input.expiresAt >= input.startsAt ||
    typeof input.requestKey !== "string" ||
    !input.requestKey.trim() ||
    input.requestKey.length < 16 ||
    input.requestKey.length > 128 ||
    !input.purpose.trim() ||
    input.purpose.length > 200 ||
    (input.location !== undefined && input.location.length > 300)
  ) {
    throw new BookingError("INVALID");
  }

  const db = websiteDb();
  const create = () =>
    db.$transaction(
      async (tx) => {
        const existing = await tx.booking.findUnique({ where: { requestKey: input.requestKey } });
        if (existing) {
          if (!sameRequest(existing, input)) throw new BookingError("CONFLICT");
          return existing;
        }
        if (input.startsAt <= new Date() || input.expiresAt <= new Date())
          throw new BookingError("INVALID");
        const since = new Date(Date.now() - 86_400_000);
        const [total, toRecipient] = await Promise.all([
          tx.booking.count({
            where: { requesterId: input.requesterId, createdAt: { gte: since } },
          }),
          tx.booking.count({
            where: {
              requesterId: input.requesterId,
              recipientId: input.recipientId,
              createdAt: { gte: since },
            },
          }),
        ]);
        if (total >= 10 || toRecipient >= 3) throw new BookingError("RATE_LIMIT");
        await assertAvailable(tx, input.recipientId, input);
        const occupied = await tx.memberEvent.findFirst({
          where: {
            memberId: { in: [input.requesterId, input.recipientId] },
            status: EventStatus.CONFIRMED,
            startsAt: { lt: input.endsAt },
            endsAt: { gt: input.startsAt },
          },
          select: { id: true },
        });
        if (occupied) throw new BookingError("CONFLICT");

        const id = randomUUID();
        return tx.booking.create({
          data: {
            id,
            requestKey: input.requestKey,
            requesterId: input.requesterId,
            recipientId: input.recipientId,
            purpose: input.purpose.trim(),
            location: input.location?.trim() || null,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            timeZone: input.timeZone,
            expiresAt: input.expiresAt,
            notifications: {
              create: {
                recipientId: input.recipientId,
                kind: BookingNotificationKind.REQUESTED,
                dedupeKey: `${id}:requested:${input.recipientId}`,
              },
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

  try {
    return await serializable(create);
  } catch (error) {
    if (hasCode(error, "P2002")) {
      const existing = await db.booking.findUnique({ where: { requestKey: input.requestKey } });
      if (existing) {
        if (!sameRequest(existing, input)) throw new BookingError("CONFLICT");
        return existing;
      }
    }
    throw error;
  }
}

export async function acceptBooking(input: {
  bookingId: string;
  recipientId: string;
}): Promise<Booking> {
  assertMemberId(input.recipientId);
  if (!input.bookingId) throw new BookingError("INVALID");
  const db = websiteDb();
  try {
    return await serializable(() =>
      db.$transaction(
        async (tx) => {
          const booking = await tx.booking.findUnique({ where: { id: input.bookingId } });
          if (!booking) throw new BookingError("NOT_FOUND");
          if (booking.recipientId !== input.recipientId) throw new BookingError("FORBIDDEN");
          if (booking.status === BookingStatus.CONFIRMED) return booking;
          if (booking.status !== BookingStatus.PENDING) throw new BookingError("CONFLICT");
          const now = new Date();
          if (booking.expiresAt <= now || booking.startsAt <= now)
            throw new BookingError("CONFLICT");
          await assertAvailable(tx, booking.recipientId, booking);

          const changed = await tx.booking.updateMany({
            where: { id: booking.id, status: BookingStatus.PENDING },
            data: { status: BookingStatus.CONFIRMED, confirmedAt: now },
          });
          if (changed.count !== 1) throw new BookingError("STALE");

          await tx.memberEvent.createMany({
            data: [booking.requesterId, booking.recipientId].map((memberId) => ({
              memberId,
              bookingId: booking.id,
              startsAt: booking.startsAt,
              endsAt: booking.endsAt,
              timeZone: booking.timeZone,
              status: EventStatus.CONFIRMED,
            })),
          });
          await tx.notificationOutbox.createMany({
            data: [booking.requesterId, booking.recipientId].map((recipientId) => ({
              bookingId: booking.id,
              recipientId,
              kind: BookingNotificationKind.CONFIRMED,
              dedupeKey: `${booking.id}:confirmed:${recipientId}`,
            })),
          });
          return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  } catch (error) {
    if (isEventOverlap(error)) throw new BookingError("CONFLICT");
    throw error;
  }
}

async function finishBooking(input: {
  bookingId: string;
  memberId: string;
  action: "withdraw" | "decline" | "cancel";
}): Promise<Booking> {
  assertMemberId(input.memberId);
  if (!input.bookingId) throw new BookingError("INVALID");
  return serializable(() =>
    websiteDb().$transaction(
      async (tx) => {
        const booking = await tx.booking.findUnique({ where: { id: input.bookingId } });
        if (!booking) throw new BookingError("NOT_FOUND");
        const canAct =
          input.action === "withdraw"
            ? booking.requesterId === input.memberId
            : input.action === "decline"
              ? booking.recipientId === input.memberId
              : booking.requesterId === input.memberId || booking.recipientId === input.memberId;
        if (!canAct) throw new BookingError("FORBIDDEN");
        const status =
          input.action === "withdraw"
            ? BookingStatus.WITHDRAWN
            : input.action === "decline"
              ? BookingStatus.DECLINED
              : BookingStatus.CANCELED;
        if (booking.status === status) return booking;
        const expected =
          input.action === "cancel" ? BookingStatus.CONFIRMED : BookingStatus.PENDING;
        if (
          booking.status !== expected ||
          (expected === BookingStatus.PENDING && booking.expiresAt <= new Date())
        )
          throw new BookingError("CONFLICT");
        const changed = await tx.booking.updateMany({
          where: { id: booking.id, status: expected },
          data: {
            status,
            ...(input.action === "cancel" ? { canceledAt: new Date() } : {}),
          },
        });
        if (changed.count !== 1) throw new BookingError("STALE");
        if (input.action === "cancel") {
          const events = await tx.memberEvent.updateMany({
            where: { bookingId: booking.id, status: EventStatus.CONFIRMED },
            data: { status: EventStatus.CANCELED },
          });
          if (events.count !== 2) throw new BookingError("STALE");
        }
        const recipientId =
          booking.requesterId === input.memberId ? booking.recipientId : booking.requesterId;
        await tx.notificationOutbox.create({
          data: {
            bookingId: booking.id,
            recipientId,
            kind:
              input.action === "withdraw"
                ? BookingNotificationKind.WITHDRAWN
                : input.action === "decline"
                  ? BookingNotificationKind.DECLINED
                  : BookingNotificationKind.CANCELED,
            dedupeKey: `${booking.id}:${input.action}:${recipientId}`,
          },
        });
        return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
}

export function withdrawBooking(input: { bookingId: string; memberId: string }): Promise<Booking> {
  return finishBooking({ ...input, action: "withdraw" });
}

export function declineBooking(input: { bookingId: string; memberId: string }): Promise<Booking> {
  return finishBooking({ ...input, action: "decline" });
}

export function cancelBooking(input: { bookingId: string; memberId: string }): Promise<Booking> {
  return finishBooking({ ...input, action: "cancel" });
}

export async function listBookingHistory(memberId: string, now: Date) {
  assertMemberId(memberId);
  const bookings = await websiteDb().booking.findMany({
    where: {
      OR: [{ requesterId: memberId }, { recipientId: memberId }],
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
      recipient: { select: { displayName: true } },
    },
  });
  return bookings.map((booking) => ({
    id: booking.id,
    purpose: booking.purpose,
    otherMember:
      booking.requesterId === memberId
        ? booking.recipient.displayName
        : booking.requester.displayName,
    status:
      booking.status === BookingStatus.PENDING
        ? ("EXPIRED" as const)
        : booking.status === BookingStatus.CONFIRMED
          ? ("ENDED" as const)
          : booking.status,
    startsAt: booking.startsAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  }));
}

function icsUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function icsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldIcsLine(line: string): string {
  const pieces: string[] = [];
  let part = "";
  let octets = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (octets + size > 75) {
      pieces.push(part);
      part = " ";
      octets = 1;
    }
    part += character;
    octets += size;
  }
  pieces.push(part);
  return pieces.join("\r\n");
}

export async function getBookingIcs(input: {
  bookingId: string;
  memberId: string;
}): Promise<string> {
  assertMemberId(input.memberId);
  if (!input.bookingId) throw new BookingError("INVALID");
  const booking = await websiteDb().booking.findUnique({ where: { id: input.bookingId } });
  if (!booking) throw new BookingError("NOT_FOUND");
  if (booking.requesterId !== input.memberId && booking.recipientId !== input.memberId) {
    throw new BookingError("NOT_FOUND");
  }
  if (booking.status !== BookingStatus.CONFIRMED || !booking.confirmedAt) {
    throw new BookingError("CONFLICT");
  }
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HsuLab//Booking//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:urn:uuid:${booking.icsUid}`,
    `DTSTAMP:${icsUtc(booking.confirmedAt)}`,
    `DTSTART:${icsUtc(booking.startsAt)}`,
    `DTEND:${icsUtc(booking.endsAt)}`,
    "SEQUENCE:0",
    "STATUS:CONFIRMED",
    `SUMMARY:${icsText(booking.purpose)}`,
    ...(booking.location ? [`LOCATION:${icsText(booking.location)}`] : []),
    `DESCRIPTION:${icsText(`Original time zone: ${booking.timeZone}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}
