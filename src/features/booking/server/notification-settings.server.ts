import { websiteDb } from "@/server/db.server";
import { Prisma } from "@/generated/prisma/client";
import { assertMemberId, BookingError } from "./booking.server";
import { mailConfigured } from "./mail.server";
import { isPushEndpoint, pushPublicKey } from "./push.server";

// Trusted server callers authenticate the member; this module is not an HTTP API.

export type NotificationPreferences = {
  emailRequests: boolean;
  emailUpdates: boolean;
  emailReminders: boolean;
  pushRequests: boolean;
  pushUpdates: boolean;
  pushReminders: boolean;
};

export const defaultPreferences: NotificationPreferences = {
  emailRequests: true,
  emailUpdates: true,
  emailReminders: false,
  pushRequests: true,
  pushUpdates: true,
  pushReminders: true,
};

export async function getNotificationSettings(memberId: string) {
  assertMemberId(memberId);
  const db = websiteDb();
  const [preferences, member, devices] = await Promise.all([
    db.notificationPreference.findUnique({ where: { memberId } }),
    db.member.findUnique({ where: { id: memberId }, select: { notificationEmail: true } }),
    db.pushSubscription.findMany({
      where: { memberId },
      orderBy: { createdAt: "desc" },
      select: { id: true, endpoint: true, label: true, createdAt: true, lastSuccessAt: true },
    }),
  ]);
  const {
    memberId: _,
    updatedAt: __,
    ...saved
  } = preferences ?? {
    memberId,
    updatedAt: null,
    ...defaultPreferences,
  };
  return {
    preferences: saved,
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
    })),
  };
}

export async function saveNotificationPreferences(
  memberId: string,
  preferences: NotificationPreferences,
) {
  assertMemberId(memberId);
  await websiteDb().notificationPreference.upsert({
    where: { memberId },
    create: { memberId, ...preferences },
    update: preferences,
  });
}

/** Endpoint ownership is immutable; a URL does not authorize a device transfer. */
export async function savePushSubscription(
  memberId: string,
  input: { endpoint: string; p256dh: string; auth: string; label: string },
) {
  assertMemberId(memberId);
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
  const label = input.label.replace(/\s+/g, " ").trim().slice(0, 100) || "瀏覽器";
  try {
    await db.pushSubscription.upsert({
      where: { endpoint: input.endpoint, memberId },
      create: { memberId, ...input, label },
      update: { p256dh: input.p256dh, auth: input.auth, label, failures: 0 },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new BookingError("FORBIDDEN");
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025")
      throw new BookingError("CONFLICT");
    throw error;
  }
}

export async function removePushSubscription(memberId: string, endpointOrId: string) {
  assertMemberId(memberId);
  await websiteDb().pushSubscription.deleteMany({
    where: { memberId, OR: [{ id: endpointOrId }, { endpoint: endpointOrId }] },
  });
}
