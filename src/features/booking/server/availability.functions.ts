import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  addTimeOff,
  getAvailabilitySettings,
  removeTimeOff,
  saveBookingPolicy,
  saveCalendarPreferences,
  saveWeeklyRules,
} from "./availability-settings.server";
import { act, requireMember } from "./member-guard.server";
import { saveCalendarSharing } from "./member-calendar.server";

export const getAvailabilitySettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  const settings = await getAvailabilitySettings(await requireMember());
  return {
    ...settings,
    timeOff: settings.timeOff.map((row) => ({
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
    }),
  )
  .handler(({ data }) => act((id) => saveBookingPolicy(id, data)));

export const saveCalendarPreferencesFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      weekStart: z.union([z.literal(0), z.literal(1)]),
      defaultMeetingMinutes: z.number().int(),
      defaultAlertMinutes: z.number().int().nullable(),
    }),
  )
  .handler(({ data }) => act((id) => saveCalendarPreferences(id, data)));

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

/** 讓實驗室成員查看我的行事曆 (成員行事曆). */
export const saveCalendarSharingFn = createServerFn({ method: "POST" })
  .validator(z.object({ shareCalendar: z.boolean() }))
  .handler(({ data }) => act((id) => saveCalendarSharing(id, data.shareCalendar)));
