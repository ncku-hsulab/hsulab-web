import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import {
  notificationText,
  type NotificationFacts,
} from "@/features/booking/lib/notification-content";
import {
  defineTopic,
  type RenderContext,
  type TopicAction,
} from "@/features/notifications/lib/topic";

// Booking and reminder notification topics. Texts come from notification-content (the same
// words as before the unified system); the facts are a snapshot taken when it was queued.

const iso = z.iso.datetime();
const bookingData = z.object({
  title: z.string().max(300),
  startsAt: iso,
  endsAt: iso,
  location: z.string().max(300).nullish(),
  /** The organizer: their text reads "已確認", an invitee's "你已加入". */
  organizerId: z.string().max(128),
  /** booking.responded: what the actor did. */
  response: z.enum(["accepted", "left"]).nullish(),
});
export type BookingNotificationData = z.infer<typeof bookingData>;

const reminderData = z.object({
  title: z.string().max(300),
  /** The occurrence it announces. */
  startsAt: iso,
  endsAt: iso,
  location: z.string().max(300).nullish(),
  allDay: z.boolean().optional(),
  /** Minutes before the start (negative: after an all-day start). */
  minutes: z.number().int(),
  /** A booking's event links to the booking. */
  bookingId: z.string().max(128).nullish(),
});
export type ReminderNotificationData = z.infer<typeof reminderData>;

export const bookingUrl = (bookingId: string) =>
  `/workspace/calendar?${new URLSearchParams({ booking: bookingId })}`;

function text(
  kind: NotificationFacts["kind"],
  facts: Omit<NotificationFacts, "kind" | "startsAt" | "endsAt" | "timeZone" | "url" | "actor">,
  data: { startsAt: string; endsAt: string },
  context: RenderContext,
) {
  const words = notificationText({
    ...facts,
    kind,
    actor: context.actorName,
    startsAt: new Date(data.startsAt),
    endsAt: new Date(data.endsAt),
    timeZone: context.timeZone,
    url: context.absoluteUrl,
  });
  return { title: words.title, body: words.body, text: words.text };
}

/** The invitee may still answer: their own, unanswered, unexpired, on a live request. */
async function canAnswer({
  recipientId,
  subject,
}: {
  recipientId: string;
  subject: { id: string };
}) {
  const me = await websiteDb().bookingParticipant.findUnique({
    where: { bookingId_memberId: { bookingId: subject.id, memberId: recipientId } },
    select: {
      response: true,
      expiresAt: true,
      booking: { select: { status: true, startsAt: true } },
    },
  });
  const now = new Date();
  return Boolean(
    me &&
    me.response === "PENDING" &&
    me.expiresAt > now &&
    me.booking.startsAt > now &&
    (me.booking.status === "PENDING" || me.booking.status === "CONFIRMED"),
  );
}

const answerActions: Record<"accept" | "decline", TopicAction> = {
  accept: {
    title: "接受",
    done: "已接受邀請",
    authorize: canAnswer,
    async run({ recipientId, subject }) {
      const { acceptBooking } = await import("./booking.server");
      await acceptBooking({ bookingId: subject.id, memberId: recipientId });
    },
  },
  decline: {
    title: "婉拒",
    done: "已婉拒邀請",
    authorize: canAnswer,
    async run({ recipientId, subject }) {
      const { declineBooking } = await import("./booking.server");
      await declineBooking({ bookingId: subject.id, memberId: recipientId });
    },
  },
};

function bookingTopic(
  key: string,
  kind: Exclude<NotificationFacts["kind"], "REMINDER">,
  actions?: Record<string, TopicAction>,
) {
  return defineTopic<BookingNotificationData>({
    key,
    category: kind === "REQUESTED" ? "invitation" : "booking",
    data: bookingData,
    url: (subject) => bookingUrl(subject.id),
    tag: (subject) => subject.id,
    render: (_locale, data, context) =>
      text(
        kind,
        {
          organizer: data.organizerId === context.recipientId,
          response: data.response ?? null,
          title: data.title,
          location: data.location ?? null,
        },
        data,
        context,
      ),
    actions,
  });
}

export const bookingTopics = {
  requested: bookingTopic("booking.requested", "REQUESTED", answerActions),
  confirmed: bookingTopic("booking.confirmed", "CONFIRMED"),
  withdrawn: bookingTopic("booking.withdrawn", "WITHDRAWN"),
  declined: bookingTopic("booking.declined", "DECLINED"),
  canceled: bookingTopic("booking.canceled", "CANCELED"),
  expired: bookingTopic("booking.expired", "EXPIRED"),
  responded: bookingTopic("booking.responded", "RESPONDED"),
};

export const reminderTopic = defineTopic<ReminderNotificationData>({
  key: "reminder.event",
  category: "reminder",
  data: reminderData,
  url: (subject, data) =>
    data.bookingId
      ? bookingUrl(data.bookingId)
      : `/workspace/calendar?${new URLSearchParams({ event: subject.id, at: data.startsAt })}`,
  tag: (subject, data) => data.bookingId ?? `${subject.id}:${new Date(data.startsAt).getTime()}`,
  render: (_locale, data, context) =>
    text(
      "REMINDER",
      {
        organizer: false,
        title: data.title,
        location: data.location ?? null,
        reminderMinutes: data.minutes,
        allDay: data.allDay ?? false,
      },
      data,
      context,
    ),
});

/** Topic key → the legacy kind label the calendar's 動態 shows. */
export const bookingKindOf: Record<string, NotificationFacts["kind"]> = {
  "booking.requested": "REQUESTED",
  "booking.confirmed": "CONFIRMED",
  "booking.withdrawn": "WITHDRAWN",
  "booking.declined": "DECLINED",
  "booking.canceled": "CANCELED",
  "booking.expired": "EXPIRED",
  "booking.responded": "RESPONDED",
  "reminder.event": "REMINDER",
};
