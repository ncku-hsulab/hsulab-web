import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { BookingStatus, EventShowAs, EventStatus } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { icsCalendar, type IcsEvent } from "@/features/booking/lib/ics";
import { assertMemberId, BookingError } from "./booking.server";
import { identityStatusSelect, isActiveIdentity } from "@/features/auth/lib/identity-status";

// A private, read-only subscription URL. The token is a bearer secret: looked up by
// SHA-256, kept AES-GCM-sealed (key derived from WEBSITE_SESSION_SECRET) so its owner
// can see it again, never logged, revocable and replaceable at any time.

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function sealKey() {
  const secret = process.env.WEBSITE_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new BookingError("UNAVAILABLE");
  return Buffer.from(hkdfSync("sha256", secret, "hsulab", "calendar-feed-token", 32));
}

function seal(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealKey(), iv);
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

function unseal(value: string): string | null {
  try {
    const raw = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", sealKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    // The session secret was rotated: the link still works, but must be regenerated to show.
    return null;
  }
}

export function feedPath(token: string) {
  return `/calendar-feed/${token}.ics`;
}

export async function getCalendarFeed(memberId: string) {
  assertMemberId(memberId);
  const feed = await websiteDb().calendarFeed.findUnique({ where: { memberId } });
  if (!feed) return null;
  const token = unseal(feed.tokenSealed);
  return {
    path: token ? feedPath(token) : null,
    createdAt: feed.createdAt.toISOString(),
    lastReadAt: feed.lastReadAt?.toISOString() ?? null,
  };
}

/** Creates the link, or replaces it (the old one stops working immediately). */
export async function rotateCalendarFeed(memberId: string) {
  assertMemberId(memberId);
  const token = randomBytes(32).toString("base64url");
  const data = { tokenHash: hashToken(token), tokenSealed: seal(token), lastReadAt: null };
  await websiteDb().calendarFeed.upsert({
    where: { memberId },
    create: { memberId, ...data },
    update: { ...data, createdAt: new Date() },
  });
  return feedPath(token);
}

export async function revokeCalendarFeed(memberId: string) {
  assertMemberId(memberId);
  await websiteDb().calendarFeed.deleteMany({ where: { memberId } });
}

/**
 * The subscribed calendar: the member's own events and confirmed meetings from 90 days
 * ago on. Meetings canceled in the last 30 days stay as CANCELLED so clients remove them.
 * Pending invitations are never included.
 */
export async function calendarFeedIcs(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const db = websiteDb();
  const feed = await db.calendarFeed.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { member: { select: identityStatusSelect } },
  });
  // A feed follows its profile's central account: unbound or reported gone, it stops.
  if (!feed || !isActiveIdentity(feed.member)) return null;
  const now = new Date();
  if (!feed.lastReadAt || now.getTime() - feed.lastReadAt.getTime() > 600_000)
    await db.calendarFeed.update({ where: { memberId: feed.memberId }, data: { lastReadAt: now } });
  const since = new Date(now.getTime() - 90 * 86_400_000);
  const recently = new Date(now.getTime() - 30 * 86_400_000);
  const events = await db.memberEvent.findMany({
    where: {
      memberId: feed.memberId,
      OR: [
        { status: EventStatus.CONFIRMED, recurrence: null, endsAt: { gt: since } },
        {
          status: EventStatus.CONFIRMED,
          recurrence: { not: null },
          OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gt: since } }],
        },
        { status: EventStatus.CANCELED, bookingId: { not: null }, updatedAt: { gt: recently } },
      ],
    },
    include: { booking: true },
    orderBy: { startsAt: "asc" },
    take: 3000,
  });
  const items: IcsEvent[] = events.map((event) => {
    const booking = event.booking;
    const canceled =
      event.status === EventStatus.CANCELED || booking?.status === BookingStatus.CANCELED;
    return {
      uid: `urn:uuid:${booking?.icsUid ?? event.icsUid}`,
      sequence: booking ? booking.sequence : event.sequence,
      stamp: booking ? booking.updatedAt : event.updatedAt,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      timeZone: event.timeZone,
      allDay: event.allDay,
      title: booking?.purpose ?? event.title ?? "",
      location: booking?.location ?? event.location,
      url: booking?.url ?? event.url,
      notes: booking?.notes ?? event.notes,
      recurrence: event.recurrence,
      exdates: event.exdates,
      alerts: event.alerts,
      status: canceled ? "CANCELLED" : "CONFIRMED",
      busy: Boolean(booking) || event.showAs === EventShowAs.BUSY,
    };
  });
  return icsCalendar(items, "HsuLab 行事曆");
}
