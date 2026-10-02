import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { listBookableRecipients } from "./booking-availability.server";
import {
  addAvailability,
  addPersonalEvent,
  acceptBooking,
  BookingError,
  cancelBooking,
  cancelPersonalEvent,
  declineBooking,
  listBookingHistory,
  requestBooking,
  withdrawBooking,
} from "./booking.server";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import {
  listBookingNotifications,
  markBookingNotificationRead,
} from "./booking-notifications.server";

const windowSchema = z.object({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  timeZone: z.string().min(1).max(100),
});
const requestSchema = windowSchema.extend({
  recipientId: z.string().min(8).max(128),
  requestKey: z.uuid(),
  purpose: z.string().trim().min(1).max(200),
  location: z.string().trim().max(300).optional(),
});
const recordId = z.string().min(8).max(128);
const bookingIdSchema = z.object({ bookingId: z.uuid() });
const personalEventSchema = windowSchema.extend({ title: z.string().trim().min(1).max(200) });

async function requireMember() {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (identity?.state === "unavailable") throw new BookingError("UNAVAILABLE");
  if (!identity || identity.state !== "authenticated" || !identity.member)
    throw new BookingError("FORBIDDEN");
  return identity.member.id;
}

function result(error: unknown) {
  if (error instanceof BookingError) return { ok: false as const, error: error.code };
  return { ok: false as const, error: "UNAVAILABLE" as const };
}

export const getCalendar = createServerFn({ method: "GET" })
  .validator(z.object({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime() }).optional())
  .handler(async ({ data }) => {
    const memberId = await requireMember();
    const db = websiteDb();
    const now = new Date();
    const window = {
      startsAt: data ? new Date(data.startsAt) : now,
      endsAt: data ? new Date(data.endsAt) : new Date(now.getTime() + 7 * 86_400_000),
    };
    if (
      window.startsAt >= window.endsAt ||
      window.endsAt.getTime() - window.startsAt.getTime() > 8 * 86_400_000 ||
      window.startsAt.getTime() < now.getTime() - 366 * 86_400_000 ||
      window.endsAt.getTime() > now.getTime() + 366 * 86_400_000
    )
      throw new BookingError("INVALID");
    const [events, incoming, outgoing, availability, recipients, notifications, history] =
      await Promise.all([
        db.memberEvent.findMany({
          where: {
            memberId,
            status: "CONFIRMED",
            startsAt: { lt: window.endsAt },
            endsAt: { gt: window.startsAt },
          },
          orderBy: { startsAt: "asc" },
          take: 1001,
          include: {
            booking: {
              select: {
                requesterId: true,
                requester: { select: { displayName: true } },
                recipient: { select: { displayName: true } },
                purpose: true,
                location: true,
              },
            },
          },
        }),
        db.booking.findMany({
          where: { recipientId: memberId, status: "PENDING", expiresAt: { gt: now } },
          orderBy: { startsAt: "asc" },
          take: 30,
          include: { requester: { select: { displayName: true } } },
        }),
        db.booking.findMany({
          where: { requesterId: memberId, status: "PENDING", expiresAt: { gt: now } },
          orderBy: { startsAt: "asc" },
          take: 30,
          include: { recipient: { select: { displayName: true } } },
        }),
        db.memberAvailability.findMany({
          where: { memberId, endsAt: { gt: now } },
          orderBy: { startsAt: "asc" },
          take: 100,
        }),
        listBookableRecipients(memberId, now, window),
        listBookingNotifications(memberId),
        listBookingHistory(memberId, now),
      ]);
    if (events.length > 1000) throw new BookingError("UNAVAILABLE");
    return {
      events: events.map((event) => ({
        id: event.id,
        bookingId: event.bookingId,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
        otherMember: event.booking
          ? event.booking.requesterId === memberId
            ? event.booking.recipient.displayName
            : event.booking.requester.displayName
          : null,
        purpose: event.booking?.purpose ?? null,
        location: event.booking?.location ?? null,
        title: event.title,
      })),
      incoming: incoming.map((booking) => ({
        id: booking.id,
        from: booking.requester.displayName,
        purpose: booking.purpose,
        location: booking.location,
        startsAt: booking.startsAt.toISOString(),
        endsAt: booking.endsAt.toISOString(),
        expiresAt: booking.expiresAt.toISOString(),
      })),
      outgoing: outgoing.map((booking) => ({
        id: booking.id,
        to: booking.recipient.displayName,
        purpose: booking.purpose,
        location: booking.location,
        startsAt: booking.startsAt.toISOString(),
        endsAt: booking.endsAt.toISOString(),
        expiresAt: booking.expiresAt.toISOString(),
      })),
      availability: availability.map((window) => ({
        id: window.id,
        startsAt: window.startsAt.toISOString(),
        endsAt: window.endsAt.toISOString(),
        timeZone: window.timeZone,
      })),
      recipients,
      ...notifications,
      history,
    };
  });

export const getBookingNotificationsFn = createServerFn({ method: "GET" })
  .validator(z.object({ id: recordId, createdAt: z.iso.datetime() }).optional())
  .handler(async ({ data }) => listBookingNotifications(await requireMember(), data));

export const markBookingNotificationReadFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: recordId }))
  .handler(async ({ data }) => {
    try {
      const readAt = await markBookingNotificationRead(await requireMember(), data.id);
      return { ok: true as const, readAt };
    } catch (error) {
      return result(error);
    }
  });

export const addAvailabilityFn = createServerFn({ method: "POST" })
  .validator(windowSchema)
  .handler(async ({ data }) => {
    try {
      const memberId = await requireMember();
      const startsAt = new Date(data.startsAt);
      const endsAt = new Date(data.endsAt);
      if (
        startsAt.getTime() < Date.now() + 3_600_000 ||
        endsAt.getTime() - startsAt.getTime() > 12 * 3_600_000 ||
        startsAt.getTime() > Date.now() + 90 * 86_400_000
      )
        return { ok: false as const, error: "INVALID" as const };
      await addAvailability({ memberId, startsAt, endsAt, timeZone: data.timeZone });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });

export const addPersonalEventFn = createServerFn({ method: "POST" })
  .validator(personalEventSchema)
  .handler(async ({ data }) => {
    try {
      const memberId = await requireMember();
      const startsAt = new Date(data.startsAt);
      const endsAt = new Date(data.endsAt);
      if (startsAt.getTime() > Date.now() + 365 * 86_400_000)
        return { ok: false as const, error: "INVALID" as const };
      await addPersonalEvent({
        memberId,
        title: data.title,
        startsAt,
        endsAt,
        timeZone: data.timeZone,
      });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });

export const cancelPersonalEventFn = createServerFn({ method: "POST" })
  .validator(z.object({ eventId: z.string().min(8).max(128) }))
  .handler(async ({ data }) => {
    try {
      await cancelPersonalEvent({ memberId: await requireMember(), eventId: data.eventId });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });

export const removeAvailabilityFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(8).max(128) }))
  .handler(async ({ data }) => {
    try {
      const memberId = await requireMember();
      const deleted = await websiteDb().memberAvailability.deleteMany({
        where: { id: data.id, memberId },
      });
      return deleted.count
        ? { ok: true as const }
        : { ok: false as const, error: "NOT_FOUND" as const };
    } catch (error) {
      return result(error);
    }
  });

export const requestBookingFn = createServerFn({ method: "POST" })
  .validator(requestSchema)
  .handler(async ({ data }) => {
    try {
      const requesterId = await requireMember();
      const recipient = await websiteDb().member.findFirst({
        where: { id: data.recipientId, isListed: true },
        select: { id: true },
      });
      if (!recipient) return { ok: false as const, error: "NOT_FOUND" as const };
      const startsAt = new Date(data.startsAt);
      const endsAt = new Date(data.endsAt);
      if (
        startsAt.getTime() < Date.now() + 3_600_000 ||
        endsAt.getTime() - startsAt.getTime() > 3_600_000 ||
        startsAt.getTime() > Date.now() + 90 * 86_400_000
      )
        return { ok: false as const, error: "INVALID" as const };
      const expiresAt = new Date(Math.min(Date.now() + 86_400_000, startsAt.getTime() - 1_800_000));
      await requestBooking({
        requesterId,
        recipientId: recipient.id,
        startsAt,
        endsAt,
        expiresAt,
        timeZone: data.timeZone,
        requestKey: data.requestKey,
        purpose: data.purpose,
        location: data.location,
      });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });

export const acceptBookingFn = createServerFn({ method: "POST" })
  .validator(bookingIdSchema)
  .handler(async ({ data }) => {
    try {
      await acceptBooking({ bookingId: data.bookingId, recipientId: await requireMember() });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });

export const cancelBookingFn = createServerFn({ method: "POST" })
  .validator(bookingIdSchema)
  .handler(async ({ data }) => {
    try {
      await cancelBooking({ bookingId: data.bookingId, memberId: await requireMember() });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });

export const declineBookingFn = createServerFn({ method: "POST" })
  .validator(bookingIdSchema)
  .handler(async ({ data }) => {
    try {
      await declineBooking({ bookingId: data.bookingId, memberId: await requireMember() });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });

export const withdrawBookingFn = createServerFn({ method: "POST" })
  .validator(bookingIdSchema)
  .handler(async ({ data }) => {
    try {
      await withdrawBooking({ bookingId: data.bookingId, memberId: await requireMember() });
      return { ok: true as const };
    } catch (error) {
      return result(error);
    }
  });
