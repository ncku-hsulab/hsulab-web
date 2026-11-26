// What a notification, history row, search result or email link points at, and how to find
// it in a loaded calendar so every list opens the same detail as the calendar itself.
import type { BookingCategory } from "./booking-categories";

/** A booking, or one occurrence of an event (`at` is that occurrence's start). */
export type Subject = {
  bookingId?: string | null;
  eventId?: string | null;
  at?: string | null;
  /** The subject's time, to load the calendar around it when it is not on screen. */
  startsAt?: string | null;
  endsAt?: string | null;
};

/** What is still known about a subject that is no longer on any calendar. */
export type SubjectRecord = {
  title: string;
  category?: BookingCategory | null;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  location?: string | null;
  people?: string | null;
  /** Why it is only a record, e.g. "已取消" or "行程已刪除". */
  status: string;
};

type Shaped = {
  events: { id: string; startsAt: string; booking: { id: string } | null }[];
  invitations: { bookingId: string }[];
  organizing: { bookingId: string }[];
};

export type Found<C extends Shaped> =
  | { kind: "invitation"; invitation: C["invitations"][number] }
  | { kind: "organizing"; booking: C["organizing"][number] }
  | { kind: "event"; event: C["events"][number] };

/** The same order email links use: an answer I owe, a meeting I run, then my calendar. */
export function findSubject<C extends Shaped>(calendar: C, subject: Subject): Found<C> | null {
  const at = subject.at ? new Date(subject.at).toISOString() : null;
  if (subject.bookingId) {
    const invitation = calendar.invitations.find((item) => item.bookingId === subject.bookingId);
    if (invitation) return { kind: "invitation", invitation };
    const booking = calendar.organizing.find((item) => item.bookingId === subject.bookingId);
    if (booking) return { kind: "organizing", booking };
  }
  const event = calendar.events.find(
    (item) =>
      (subject.bookingId && item.booking?.id === subject.bookingId) ||
      (subject.eventId && item.id === subject.eventId && (!at || item.startsAt === at)),
  );
  return event ? { kind: "event", event } : null;
}

/** The calendar window to load for a subject that is not on screen (at most a week). */
export function subjectWindow(subject: Subject): { startsAt: string; endsAt: string } | null {
  const start = subject.at ?? subject.startsAt;
  if (!start) return null;
  const from = new Date(start);
  if (Number.isNaN(from.getTime())) return null;
  const end = subject.endsAt ? new Date(subject.endsAt) : null;
  const to =
    end && end > from && end.getTime() - from.getTime() <= 7 * 86_400_000
      ? end
      : new Date(from.getTime() + 60_000);
  return { startsAt: from.toISOString(), endsAt: to.toISOString() };
}
