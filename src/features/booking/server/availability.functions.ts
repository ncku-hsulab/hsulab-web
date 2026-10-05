import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  addAvailability,
  addTimeOff,
  getAvailabilitySettings,
  removeAvailability,
  removeTimeOff,
  saveBookingPolicy,
  saveWeeklyRules,
} from "./availability-settings.server";
import { BookingError } from "./booking.server";
import { act, requireMember } from "./member-guard.server";

export const getAvailabilitySettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  const settings = await getAvailabilitySettings(await requireMember());
  return {
    ...settings,
    timeOff: settings.timeOff.map((row) => ({
      ...row,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
    })),
    extras: settings.extras.map((row) => ({
      ...row,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
    })),
  };
});

export const saveBookingPolicyFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      accepting: z.boolean(),
      timeZone: z.string().min(1).max(100),
      durations: z.array(z.number().int()).min(1).max(6),
      bufferMinutes: z.number().int(),
      minNoticeMinutes: z.number().int(),
      maxDaysAhead: z.number().int(),
    }),
  )
  .handler(({ data }) => act((id) => saveBookingPolicy(id, data)));

export const saveWeeklyRulesFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      rules: z
        .array(
          z.object({
            weekday: z.number().int(),
            startMinute: z.number().int(),
            endMinute: z.number().int(),
          }),
        )
        .max(42),
    }),
  )
  .handler(({ data }) => act((id) => saveWeeklyRules(id, data.rules)));

export const addTimeOffFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      note: z.string().trim().max(100).nullable().optional(),
    }),
  )
  .handler(({ data }) =>
    act((id) =>
      addTimeOff(id, {
        startsAt: new Date(data.startsAt),
        endsAt: new Date(data.endsAt),
        note: data.note,
      }),
    ),
  );

export const removeTimeOffFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(8).max(128) }))
  .handler(({ data }) => act((id) => removeTimeOff(id, data.id)));

export const addExtraSlotFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      timeZone: z.string().max(100),
    }),
  )
  .handler(({ data }) =>
    act(async (memberId) => {
      const startsAt = new Date(data.startsAt);
      const endsAt = new Date(data.endsAt);
      if (
        startsAt.getTime() < Date.now() ||
        endsAt.getTime() - startsAt.getTime() > 12 * 3_600_000 ||
        startsAt.getTime() > Date.now() + 366 * 86_400_000
      )
        throw new BookingError("INVALID");
      await addAvailability({ memberId, startsAt, endsAt, timeZone: data.timeZone });
    }),
  );

export const removeExtraSlotFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(8).max(128) }))
  .handler(({ data }) => act((id) => removeAvailability(id, data.id)));
