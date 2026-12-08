import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { websiteDb } from "@/server/db.server";
import {
  ACTIVITY_PAGE,
  activityCursor,
  nameActivity,
  parseActivityCursor,
  readActivity,
} from "./activity.server";

/** 操作紀錄, one page older than `before`; administrators only. */
export const listActivity = createServerFn({ method: "GET" })
  .validator(z.strictObject({ before: z.string().min(1).max(120) }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const identity = await currentIdentity();
    if (identity?.state !== "authenticated" || !identity.member)
      return { state: "signed-out" as const };
    if (identityLevel(identity) !== "admin") return { state: "forbidden" as const };
    const cursor = parseActivityCursor(data.before);
    if (!cursor) return { state: "invalid" as const };
    const db = websiteDb();
    const rows = await readActivity(db, ACTIVITY_PAGE + 1, cursor);
    const items = await nameActivity(db, rows.slice(0, ACTIVITY_PAGE));
    const last = items.at(-1);
    return {
      state: "ok" as const,
      items,
      nextCursor: rows.length > ACTIVITY_PAGE && last ? activityCursor(last) : null,
    };
  });
