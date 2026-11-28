// 成員行事曆 (approved 2026-11-28): what one member's calendar looks like to the rest of the
// lab. Public events keep their title, time and place; private ones are anonymous busy time;
// events shown as free never get here. A progress report is public with its subject, place
// and people, other meetings are only "會議" (the booking rules of 2026-11-26).
import type { BookingCategory } from "./booking-categories";

/** What every member may know of a confirmed progress report. */
export type PublicMeeting = {
  category: BookingCategory;
  purpose: string;
  location: string | null;
  organizer: string;
  people: string[];
};

/** One occurrence as the server read it. `detail` is null when the event is not public. */
export type SharedSource = {
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  isBooking: boolean;
  detail: { title: string | null; location: string | null } | null;
  meeting: PublicMeeting | null;
};

export type SharedBlock =
  | {
      key: string;
      kind: "event";
      startsAt: string;
      endsAt: string;
      allDay: boolean;
      title: string;
      location: string | null;
    }
  | ({
      key: string;
      kind: "meeting";
      startsAt: string;
      endsAt: string;
      allDay: boolean;
    } & PublicMeeting)
  | { key: string; kind: "busy"; startsAt: string; endsAt: string; allDay: boolean };

function block(source: SharedSource, key: string): SharedBlock {
  const time = {
    key,
    startsAt: source.startsAt.toISOString(),
    endsAt: source.endsAt.toISOString(),
    allDay: source.allDay,
  };
  if (source.meeting) {
    const { category, purpose, location, organizer, people } = source.meeting;
    return { ...time, kind: "meeting", category, purpose, location, organizer, people };
  }
  if (source.detail)
    return {
      ...time,
      kind: "event",
      title: source.detail.title || (source.isBooking ? "會議" : "行程"),
      location: source.detail.location || null,
    };
  return { ...time, kind: "busy" };
}

/**
 * The blocks another member receives, in time order. Every block is built from scratch, so
 * nothing the source carries beyond these fields can leave; keys are positions, never ids.
 */
export function sharedBlocks(sources: SharedSource[]): SharedBlock[] {
  return [...sources]
    .sort(
      (a, b) =>
        a.startsAt.getTime() - b.startsAt.getTime() || a.endsAt.getTime() - b.endsAt.getTime(),
    )
    .map((source, index) => block(source, String(index)));
}
