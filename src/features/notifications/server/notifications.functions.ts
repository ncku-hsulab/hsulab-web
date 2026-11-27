import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { act, requireMember } from "@/features/booking/server/member-guard.server";
import { markAllRead, markRead } from "./inbox.server";
import {
  getNotificationSettings,
  removePushSubscription,
  renamePushSubscription,
  saveNotificationPreference,
  savePushSubscription,
  saveQuietHours,
  sendTestPush,
} from "./preferences.server";

// Browser-callable: every handler authenticates the member on the server and acts only
// on their own notifications, switches and devices.

const recordId = z.string().min(8).max(128);
const levelOf = async () => identityLevel(await currentIdentity());

export const markNotificationReadFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: recordId }))
  .handler(async ({ data }) => {
    let readAt: string | null | undefined;
    const result = await act(async (memberId) => {
      readAt = await markRead(memberId, data.id);
    });
    if (!result.ok) return result;
    if (readAt === undefined) return { ok: false as const, error: "NOT_FOUND" as const };
    if (!readAt) return { ok: false as const, error: "UNAVAILABLE" as const };
    // The stored time, so repeated reads (and other tabs) agree on one value.
    return { ok: true as const, readAt };
  });

export const markAllNotificationsReadFn = createServerFn({ method: "POST" })
  .validator(z.object({ category: z.string().max(40).optional() }).optional())
  .handler(({ data }) => act((memberId) => markAllRead(memberId, data?.category)));

export const getNotificationSettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  const memberId = await requireMember();
  return getNotificationSettings(memberId, await levelOf());
});

export const saveNotificationPreferenceFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      category: z.string().min(1).max(40),
      channel: z.enum(["inbox", "email", "push"]),
      enabled: z.boolean(),
    }),
  )
  .handler(({ data }) =>
    act(async (memberId) => saveNotificationPreference(memberId, await levelOf(), data)),
  );

export const saveQuietHoursFn = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        start: z.number().int(),
        end: z.number().int(),
        timeZone: z.string().min(1).max(100),
      })
      .nullable(),
  )
  .handler(({ data }) => act((memberId) => saveQuietHours(memberId, data)));

export const savePushSubscriptionFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      endpoint: z.url().max(2000),
      p256dh: z.string().max(200),
      auth: z.string().max(100),
      label: z.string().max(200),
    }),
  )
  .handler(({ data }) => act((memberId) => savePushSubscription(memberId, data)));

export const renamePushSubscriptionFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: recordId, label: z.string().max(200) }))
  .handler(({ data }) => act((memberId) => renamePushSubscription(memberId, data.id, data.label)));

export const removePushSubscriptionFn = createServerFn({ method: "POST" })
  .validator(z.object({ target: z.string().min(8).max(2000) }))
  .handler(({ data }) => act((memberId) => removePushSubscription(memberId, data.target)));

export const sendTestPushFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: recordId }))
  .handler(({ data }) => act((memberId) => sendTestPush(memberId, data.id)));
