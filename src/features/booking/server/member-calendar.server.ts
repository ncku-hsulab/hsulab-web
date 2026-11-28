import type { TimeRange } from "@/features/booking/lib/booking-availability";
import {
  sharedBlocks,
  type PublicMeeting,
  type SharedSource,
} from "@/features/booking/lib/member-calendar";
import { occurrences } from "@/features/booking/lib/recurrence";
import { activeIdentityWhere } from "@/features/auth/lib/identity-status";
import type { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { assertMemberId, bookableMemberWhere, BookingError } from "./booking.server";
import { calendarPreferences } from "./availability-settings.server";
import { inWindowWhere } from "./calendar-time.server";

// 成員行事曆 (approved 2026-11-28). Trusted server callers authenticate the viewer; this
// module re-checks that the viewer and the viewed member are live lab members, honours the
// viewed member's opt-out and never reads a private event's title, place, link or notes.

/** People whose calendars can be opened: bookable, and bound to a live central account. */
export const viewableMemberWhere = {
  AND: [bookableMemberWhere, activeIdentityWhere],
} satisfies Prisma.MemberWhereInput;

// Per viewer, a small fixed window: paging through weeks is a few calls a minute, so this
// only stops scripted sweeps of everyone's calendar. Per process, like the other limits.
const limitWindow = 10 * 60_000;
const perWindow = 240;
const hits = new Map<string, { until: number; count: number }>();

export function calendarRateLimited(viewerId: string, now = Date.now()) {
  const entry = hits.get(viewerId);
  if (!entry || entry.until <= now) {
    if (hits.size > 10_000) hits.clear();
    hits.set(viewerId, { until: now + limitWindow, count: 1 });
    return false;
  }
  entry.count++;
  return entry.count > perWindow;
}

async function assertViewer(viewerId: string) {
  const viewer = await websiteDb().member.findFirst({
    where: { id: viewerId, ...activeIdentityWhere },
    select: { id: true },
  });
  if (!viewer) throw new BookingError("FORBIDDEN");
  if (calendarRateLimited(viewerId)) throw new BookingError("RATE_LIMIT");
}

const memberCard = {
  id: true,
  slug: true,
  displayName: true,
  title: true,
  avatarUpdatedAt: true,
  bookingSettings: { select: { shareCalendar: true, accepting: true } },
} satisfies Prisma.MemberSelect;

function card(member: Prisma.MemberGetPayload<{ select: typeof memberCard }>) {
  return {
    id: member.id,
    slug: member.slug,
    displayName: member.displayName,
    title: member.title,
    hasPhoto: Boolean(member.avatarUpdatedAt),
    shares: member.bookingSettings?.shareCalendar ?? true,
    accepting: member.bookingSettings?.accepting ?? true,
  };
}

/** Everyone whose calendar the viewer can open (those who opted out are listed too). */
export async function listCalendarMembers(viewerId: string) {
  await assertViewer(viewerId);
  const db = websiteDb();
  const [members, preferences] = await Promise.all([
    db.member.findMany({
      where: { ...viewableMemberWhere, id: { not: viewerId } },
      orderBy: [
        { featured: "desc" },
        { featuredPosition: "asc" },
        { displayName: "asc" },
        { id: "asc" },
      ],
      select: { ...memberCard, featured: true },
      take: 200,
    }),
    calendarPreferences(db, viewerId),
  ]);
  return {
    // The viewer's own week start, so every calendar reads the same way.
    weekStart: preferences.weekStart,
    members: members.map((member) => ({ ...card(member), teacher: member.featured })),
  };
}

// Only these columns are ever read; a private event's title, location, url and notes are not.
const timeColumns = {
  startsAt: true,
  endsAt: true,
  allDay: true,
  timeZone: true,
  recurrence: true,
  exdates: true,
  // Never returned: it only says whether the time belongs to a (possibly public) meeting.
  bookingId: true,
} satisfies Prisma.MemberEventSelect;
const publicColumns = { ...timeColumns, title: true, location: true } as const;

/**
 * One member's calendar as the lab sees it, for a bounded window. `ref` is their slug or
 * id. Not found for anyone the viewer cannot open; `shared: false` when they opted out.
 */
export async function memberCalendar(viewerId: string, ref: string, window: TimeRange) {
  await assertViewer(viewerId);
  const db = websiteDb();
  const found = await db.member.findFirst({
    where: { AND: [viewableMemberWhere, { OR: [{ id: ref }, { slug: ref }] }] },
    select: memberCard,
  });
  if (!found) return { state: "not-found" as const };
  const member = card(found);
  if (!member.shares) return { state: "private" as const, member };
  // Busy events and confirmed meetings; whatever is shown as free stays out.
  const shown = {
    memberId: found.id,
    OR: [{ bookingId: { not: null } }, { showAs: "BUSY" }],
  } satisfies Prisma.MemberEventWhereInput;
  const [open, closed] = await Promise.all([
    db.memberEvent.findMany({
      where: inWindowWhere({ ...shown, isPublic: true }, window),
      select: publicColumns,
      orderBy: { startsAt: "asc" },
      take: 1001,
    }),
    db.memberEvent.findMany({
      where: inWindowWhere({ ...shown, isPublic: false }, window),
      select: timeColumns,
      orderBy: { startsAt: "asc" },
      take: 1001,
    }),
  ]);
  if (open.length > 1000 || closed.length > 1000) throw new Error("Too many events in one window");
  const meetings = await progressReports(
    [...open, ...closed].flatMap((row) => row.bookingId ?? []),
    new Date(),
  );
  const expand = (row: (typeof closed)[number], detail: SharedSource["detail"]): SharedSource[] =>
    occurrences(row, window.startsAt, window.endsAt, 400).map((occurrence) => ({
      ...occurrence,
      allDay: row.allDay,
      isBooking: row.bookingId !== null,
      detail,
      meeting: (row.bookingId && meetings.get(row.bookingId)) || null,
    }));
  return {
    state: "shared" as const,
    member,
    blocks: sharedBlocks([
      ...open.flatMap((row) => expand(row, { title: row.title, location: row.location })),
      ...closed.flatMap((row) => expand(row, null)),
    ]),
  };
}

/** Confirmed progress reports among the given meetings: public to every member. */
async function progressReports(bookingIds: string[], now: Date) {
  if (!bookingIds.length) return new Map<string, PublicMeeting>();
  const rows = await websiteDb().booking.findMany({
    where: { id: { in: [...new Set(bookingIds)] }, category: "PROGRESS", status: "CONFIRMED" },
    select: {
      id: true,
      category: true,
      purpose: true,
      location: true,
      requester: { select: { displayName: true } },
      participants: {
        select: { response: true, expiresAt: true, member: { select: { displayName: true } } },
        orderBy: { invitedAt: "asc" },
      },
    },
  });
  return new Map(
    rows.map((row) => [
      row.id,
      {
        category: row.category,
        purpose: row.purpose,
        location: row.location,
        organizer: row.requester.displayName,
        people: row.participants
          .filter(
            (person) =>
              person.response === "ACCEPTED" ||
              (person.response === "PENDING" && person.expiresAt > now),
          )
          .map((person) => person.member.displayName),
      },
    ]),
  );
}

/** 個人設定 › 行事曆偏好 › 讓實驗室成員查看我的行事曆. */
export async function saveCalendarSharing(memberId: string, shareCalendar: boolean) {
  assertMemberId(memberId);
  if (typeof shareCalendar !== "boolean") throw new BookingError("INVALID");
  await websiteDb().bookingSettings.upsert({
    where: { memberId },
    create: { memberId, shareCalendar },
    update: { shareCalendar },
  });
  return { shareCalendar };
}
