import { timingSafeEqual } from "node:crypto";
import { Prisma, type NotificationChannel } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";
import { BookingError } from "@/features/booking/server/booking.server";
import { isTimeZone } from "@/features/booking/lib/zoned-time";
import {
  categories,
  categoryKeys,
  channels,
  isCategory,
  type Category,
  type Channel,
} from "@/features/notifications/lib/topic";
import { mailConfigured } from "./mail.server";
import { isPushEndpoint, pushPublicKey, sendPush } from "./web-push.server";
import { savedPreferences } from "./notify.server";

// 個人設定 › 通知與裝置. Trusted server callers authenticate the member (and pass their
// website level); this module is not an HTTP API.

const toEnum: Record<Channel, NotificationChannel> = {
  inbox: "INBOX",
  email: "EMAIL",
  push: "PUSH",
};

/** Categories this level can receive (admin topics only for administrators). */
export function visibleCategories(level: WebsiteLevel | null): Category[] {
  return categoryKeys.filter((key) => {
    const minimum = categories[key].minLevel;
    return !minimum || hasLevel(level, minimum);
  });
}

export async function getNotificationSettings(memberId: string, level: WebsiteLevel | null) {
  const db = websiteDb();
  const visible = visibleCategories(level);
  const [saved, settings, member, devices] = await Promise.all([
    Promise.all(visible.map((category) => savedPreferences(db, [memberId], category))),
    db.notificationSettings.findUnique({ where: { memberId } }),
    db.member.findUnique({ where: { id: memberId }, select: { notificationEmail: true } }),
    db.pushSubscription.findMany({
      where: { memberId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        endpoint: true,
        label: true,
        createdAt: true,
        lastSuccessAt: true,
        failures: true,
      },
    }),
  ]);
  return {
    matrix: visible.map((category, index) => {
      const mine = saved[index]!.get(memberId) ?? {};
      const info = categories[category];
      return {
        category,
        label: info.label,
        hint: info.hint,
        channels: Object.fromEntries(
          channels.map((channel) => [channel, mine[channel] ?? info.defaults[channel]]),
        ) as Record<Channel, boolean>,
      };
    }),
    quietHours:
      settings?.quietStart != null && settings.quietEnd != null
        ? { start: settings.quietStart, end: settings.quietEnd, timeZone: settings.timeZone }
        : null,
    // Masked: enough to recognise the address, not to harvest it from the page.
    email: member?.notificationEmail?.replace(/^(.).*(@.*)$/, "$1•••$2") ?? null,
    emailAvailable: mailConfigured(),
    pushKey: pushPublicKey(),
    devices: devices.map((device) => ({
      id: device.id,
      endpoint: device.endpoint,
      label: device.label,
      createdAt: device.createdAt.toISOString(),
      lastSuccessAt: device.lastSuccessAt?.toISOString() ?? null,
      failing: device.failures > 0,
    })),
  };
}

/** One switch of the category × channel matrix. */
export async function saveNotificationPreference(
  memberId: string,
  level: WebsiteLevel | null,
  input: { category: string; channel: Channel; enabled: boolean },
) {
  if (
    !isCategory(input.category) ||
    !visibleCategories(level).includes(input.category) ||
    !channels.includes(input.channel)
  )
    throw new BookingError("INVALID");
  const key = { memberId, category: input.category, channel: toEnum[input.channel] };
  await websiteDb().notificationPreference.upsert({
    where: { memberId_category_channel: key },
    create: { ...key, enabled: input.enabled },
    update: { enabled: input.enabled },
  });
}

/** Quiet hours as minutes after local midnight, or null to turn them off. */
export async function saveQuietHours(
  memberId: string,
  quiet: { start: number; end: number; timeZone: string } | null,
) {
  if (
    quiet &&
    (![quiet.start, quiet.end].every(
      (minute) => Number.isInteger(minute) && minute >= 0 && minute < 1440 && minute % 15 === 0,
    ) ||
      quiet.start === quiet.end ||
      !isTimeZone(quiet.timeZone))
  )
    throw new BookingError("INVALID");
  const data = quiet
    ? { quietStart: quiet.start, quietEnd: quiet.end, timeZone: quiet.timeZone }
    : { quietStart: null, quietEnd: null };
  await websiteDb().notificationSettings.upsert({
    where: { memberId },
    create: { memberId, ...data },
    update: data,
  });
}

const cleanLabel = (label: string) =>
  label
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim()
    .slice(0, 100);

/**
 * The same browser hands the same subscription (endpoint and keys) to whoever signs in on it.
 * A different member's row moves to the caller only when the keys match too: the `auth`
 * secret never leaves that browser and this server, so knowing an endpoint alone moves
 * nothing. The previous member stops receiving on that device.
 */
const sameSecret = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function transfersDevice(
  stored: { memberId: string; p256dh: string; auth: string } | null,
  memberId: string,
  input: { p256dh: string; auth: string },
): "own" | "transfer" | "foreign" {
  if (!stored || stored.memberId === memberId) return "own";
  return sameSecret(stored.p256dh, input.p256dh) && sameSecret(stored.auth, input.auth)
    ? "transfer"
    : "foreign";
}

export async function savePushSubscription(
  memberId: string,
  input: { endpoint: string; p256dh: string; auth: string; label: string },
) {
  if (
    !isPushEndpoint(input.endpoint) ||
    input.endpoint.length > 2000 ||
    !/^[A-Za-z0-9_-]{80,120}$/.test(input.p256dh) ||
    !/^[A-Za-z0-9_-]{16,40}$/.test(input.auth)
  )
    throw new BookingError("INVALID");
  const db = websiteDb();
  const count = await db.pushSubscription.count({
    where: { memberId, endpoint: { not: input.endpoint } },
  });
  if (count >= 10) throw new BookingError("RATE_LIMIT");
  const label = cleanLabel(input.label) || "瀏覽器";
  const stored = await db.pushSubscription.findUnique({
    where: { endpoint: input.endpoint },
    select: { memberId: true, p256dh: true, auth: true },
  });
  const ownership = transfersDevice(stored, memberId, input);
  if (ownership === "foreign") throw new BookingError("FORBIDDEN");
  try {
    if (ownership === "transfer" && stored) {
      await db.$transaction([
        db.pushSubscription.deleteMany({
          where: { endpoint: input.endpoint, memberId: stored.memberId },
        }),
        db.pushSubscription.create({ data: { memberId, ...input, label } }),
      ]);
      return;
    }
    await db.pushSubscription.upsert({
      where: { endpoint: input.endpoint, memberId },
      create: { memberId, ...input, label },
      update: { p256dh: input.p256dh, auth: input.auth, failures: 0 },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new BookingError("FORBIDDEN");
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025")
      throw new BookingError("CONFLICT");
    throw error;
  }
}

export async function renamePushSubscription(memberId: string, id: string, label: string) {
  const clean = cleanLabel(label);
  if (!clean) throw new BookingError("INVALID");
  const changed = await websiteDb().pushSubscription.updateMany({
    where: { id, memberId },
    data: { label: clean },
  });
  if (!changed.count) throw new BookingError("NOT_FOUND");
}

export async function removePushSubscription(memberId: string, endpointOrId: string) {
  await websiteDb().pushSubscription.deleteMany({
    where: { memberId, OR: [{ id: endpointOrId }, { endpoint: endpointOrId }] },
  });
}

const testedAt = new Map<string, number>();

/** Sends a test push to one of the member's own devices right away (not queued). */
export async function sendTestPush(memberId: string, id: string, now = Date.now()) {
  const db = websiteDb();
  const device = await db.pushSubscription.findFirst({ where: { id, memberId } });
  if (!device) throw new BookingError("NOT_FOUND");
  if (!pushPublicKey()) throw new BookingError("UNAVAILABLE");
  if ((testedAt.get(device.id) ?? 0) > now - 30_000) throw new BookingError("RATE_LIMIT");
  if (testedAt.size > 5000) testedAt.clear();
  testedAt.set(device.id, now);
  const result = await sendPush(device, {
    title: "測試通知",
    body: `${device.label} 可以收到 HsuLab 工作區的推播。`,
    url: "/workspace/settings",
    tag: `test:${device.id}`,
    test: true,
  });
  if (result === "gone") {
    await db.pushSubscription.deleteMany({ where: { id: device.id } });
    throw new BookingError("NOT_FOUND");
  }
  if (result !== "sent") throw new BookingError("UNAVAILABLE");
  await db.pushSubscription.update({
    where: { id: device.id },
    data: { lastSuccessAt: new Date(now), failures: 0 },
  });
}
