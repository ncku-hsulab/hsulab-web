import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  listBookingNotifications,
  markAllNotificationsRead,
  markBookingNotificationRead,
} from "./booking-notifications.server";
import { getCalendarFeed, revokeCalendarFeed, rotateCalendarFeed } from "./calendar-feed.server";
import { act, requireMember } from "./member-guard.server";

const recordId = z.string().min(8).max(128);

export const getBookingNotificationsFn = createServerFn({ method: "GET" })
  .validator(z.object({ id: recordId, createdAt: z.iso.datetime() }).optional())
  .handler(async ({ data }) => listBookingNotifications(await requireMember(), data));

export const markBookingNotificationReadFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: recordId }))
  .handler(async ({ data }) => {
    let readAt = "";
    const result = await act(async (id) => {
      readAt = await markBookingNotificationRead(id, data.id);
    });
    // The stored time, so repeated reads (and other tabs) agree on one value.
    return result.ok ? { ok: true as const, readAt } : result;
  });

export const markAllNotificationsReadFn = createServerFn({ method: "POST" }).handler(() =>
  act((id) => markAllNotificationsRead(id)),
);

export const getCalendarFeedFn = createServerFn({ method: "GET" }).handler(async () =>
  getCalendarFeed(await requireMember()),
);

export const rotateCalendarFeedFn = createServerFn({ method: "POST" }).handler(async () => {
  try {
    return { ok: true as const, path: await rotateCalendarFeed(await requireMember()) };
  } catch {
    return { ok: false as const };
  }
});

export const revokeCalendarFeedFn = createServerFn({ method: "POST" }).handler(() =>
  act((id) => revokeCalendarFeed(id)),
);
