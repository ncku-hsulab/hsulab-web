import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bookingCategories } from "@/features/booking/lib/booking-categories";
import { eventUrlSchema } from "@/features/booking/lib/event-url";
import { websiteDb } from "@/server/db.server";
import { ID_PATTERN } from "@/lib/ids";
import {
  acceptBooking,
  BookingError,
  bookableMemberWhere,
  cancelBooking,
  declineBooking,
  inviteToBooking,
  maxParticipants,
  requestBooking,
  withdrawBooking,
} from "./booking.server";
import { createEvent, deleteEvent, updateEvent } from "./events.server";
import { act } from "./member-guard.server";

const memberId = z.string().min(8).max(128);
const bookingId = z.object({ bookingId: z.string().regex(ID_PATTERN) });
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const requestSchema = z.object({
  participantIds: z.array(memberId).min(1).max(maxParticipants),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  timeZone: z.string().min(1).max(100),
  requestKey: z.uuid(),
  category: z.enum(bookingCategories),
  purpose: z.string().trim().min(1).max(200),
  location: optionalText(300),
  url: eventUrlSchema,
  notes: optionalText(4000),
});

export const requestBookingFn = createServerFn({ method: "POST" })
  .validator(requestSchema)
  .handler(({ data }) =>
    act(async (requesterId) => {
      const listed = await websiteDb().member.count({
        where: { ...bookableMemberWhere, id: { in: data.participantIds } },
      });
      if (listed !== new Set(data.participantIds).size) throw new BookingError("NOT_FOUND");
      const startsAt = new Date(data.startsAt);
      const endsAt = new Date(data.endsAt);
      const step = 15 * 60_000;
      const length = endsAt.getTime() - startsAt.getTime();
      // Any length in 15-minute steps, up to a working day (approved 2026-10-08).
      if (
        length < step ||
        length > 8 * 3_600_000 ||
        startsAt.getTime() % step !== 0 ||
        endsAt.getTime() % step !== 0 ||
        startsAt.getTime() > Date.now() + 366 * 86_400_000
      )
        throw new BookingError("INVALID");
      // A day to answer, or until 30 minutes before the meeting if that is sooner.
      const expiresAt = new Date(Math.min(Date.now() + 86_400_000, startsAt.getTime() - 1_800_000));
      await requestBooking({
        requesterId,
        participantIds: data.participantIds,
        startsAt,
        endsAt,
        expiresAt,
        timeZone: data.timeZone,
        requestKey: data.requestKey,
        category: data.category,
        purpose: data.purpose,
        location: data.location,
        url: data.url,
        notes: data.notes,
      });
    }),
  );

export const acceptBookingFn = createServerFn({ method: "POST" })
  .validator(bookingId)
  .handler(({ data }) => act((id) => acceptBooking({ bookingId: data.bookingId, memberId: id })));

export const declineBookingFn = createServerFn({ method: "POST" })
  .validator(bookingId)
  .handler(({ data }) => act((id) => declineBooking({ bookingId: data.bookingId, memberId: id })));

export const withdrawBookingFn = createServerFn({ method: "POST" })
  .validator(bookingId)
  .handler(({ data }) => act((id) => withdrawBooking({ bookingId: data.bookingId, memberId: id })));

export const cancelBookingFn = createServerFn({ method: "POST" })
  .validator(bookingId)
  .handler(({ data }) => act((id) => cancelBooking({ bookingId: data.bookingId, memberId: id })));

export const inviteToBookingFn = createServerFn({ method: "POST" })
  .validator(bookingId.extend({ participantIds: z.array(memberId).min(1).max(maxParticipants) }))
  .handler(({ data }) =>
    act((id) =>
      inviteToBooking({
        bookingId: data.bookingId,
        memberId: id,
        participantIds: data.participantIds,
      }),
    ),
  );

const recurrenceSchema = z
  .object({
    freq: z.enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]),
    interval: z.number().int().min(1).max(52),
    until: z.iso.datetime().optional(),
    count: z.number().int().min(2).max(1000).optional(),
  })
  .nullable();

const eventSchema = z.object({
  title: z.string().trim().min(1).max(200),
  location: optionalText(300),
  url: eventUrlSchema,
  notes: optionalText(4000),
  allDay: z.boolean(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  timeZone: z.string().min(1).max(100),
  recurrence: recurrenceSchema,
  alerts: z.array(z.number().int()).max(2),
  showAs: z.enum(["BUSY", "FREE"]),
  isPublic: z.boolean().default(true),
});

function eventInput(data: z.infer<typeof eventSchema>) {
  return {
    ...data,
    startsAt: new Date(data.startsAt),
    endsAt: new Date(data.endsAt),
    recurrence: data.recurrence
      ? {
          freq: data.recurrence.freq,
          interval: data.recurrence.interval,
          ...(data.recurrence.until ? { until: new Date(data.recurrence.until) } : {}),
          ...(data.recurrence.count ? { count: data.recurrence.count } : {}),
        }
      : null,
  };
}

export const createEventFn = createServerFn({ method: "POST" })
  .validator(eventSchema)
  .handler(({ data }) => act((id) => createEvent(id, eventInput(data))));

export const updateEventFn = createServerFn({ method: "POST" })
  .validator(eventSchema.extend({ eventId: memberId }))
  .handler(({ data }) =>
    act((id) => {
      const { eventId, ...rest } = data;
      return updateEvent(id, eventId, eventInput(rest));
    }),
  );

export const deleteEventFn = createServerFn({ method: "POST" })
  .validator(z.object({ eventId: memberId, occurrence: z.iso.datetime().optional() }))
  .handler(({ data }) =>
    act((id) =>
      deleteEvent(id, data.eventId, data.occurrence ? new Date(data.occurrence) : undefined),
    ),
  );
