import { createServerFn } from "@tanstack/react-start";
import { getRequestIP, setResponseHeader } from "@tanstack/react-start/server";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { websiteDb } from "@/shared/server/db.server";
import { currentIdentity } from "@/features/auth/identity.server";
const section = z.enum([
  "/",
  "research",
  "publications",
  "news",
  "blogs",
  "members",
  "pages",
  "search",
]);

// ponytail: process-local load shedding; use a shared/edge limiter for multiple instances.
// At most 8 * 60 IP hashes per minute, because only admitted writes add entries.
// No raw addresses are stored. Forwarded headers never identify a visitor here.
const writeLimits = new Map(section.options.map((name) => [name, { count: 0, pending: false }]));
const visitors = new Map<string, number>();
let salt = "";
let windowStarted = -Infinity;

export const recordPageView = createServerFn({ method: "POST" })
  .validator(z.object({ section }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    if (performance.now() - windowStarted >= 60_000) {
      windowStarted = performance.now();
      for (const limit of writeLimits.values()) limit.count = 0;
      visitors.clear();
      salt = randomBytes(32).toString("hex");
    }
    const limit = writeLimits.get(data.section)!;
    if (limit.pending || limit.count >= 60) return { ok: true };
    const ip = getRequestIP({ xForwardedFor: false });
    const visitor = ip ? createHmac("sha256", salt).update(ip).digest("hex") : undefined;
    const count = visitor ? (visitors.get(visitor) ?? 0) : 0;
    if (count >= 10) return { ok: true };
    // Reserve before the first await: concurrent requests and failed writes consume quota.
    limit.count++;
    limit.pending = true;
    if (visitor) visitors.set(visitor, count + 1);
    const day = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    try {
      await websiteDb().pageViewDaily.upsert({
        where: { day_section: { day, section: data.section } },
        create: { day, section: data.section },
        update: { views: { increment: 1 } },
      });
    } catch {
      /* Analytics never blocks reading. */
    } finally {
      limit.pending = false;
    }
    return { ok: true };
  });
export const getPageViews = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (identity?.state !== "authenticated" || !identity.member || !identity.roles.includes("admin"))
    return { sections: [], daily: [] };
  const since = new Date(Date.now() - 30 * 86400000);
  const db = websiteDb();
  const [sections, days] = await Promise.all([
    db.pageViewDaily.groupBy({
      by: ["section"],
      where: { day: { gte: since } },
      _sum: { views: true },
      orderBy: { _sum: { views: "desc" } },
    }),
    db.pageViewDaily.groupBy({
      by: ["day"],
      where: { day: { gte: since } },
      _sum: { views: true },
      orderBy: { day: "asc" },
    }),
  ]);
  return {
    sections: sections.map((row) => ({ section: row.section, views: row._sum.views ?? 0 })),
    daily: days.map((row) => ({
      day: row.day.toISOString().slice(0, 10),
      views: row._sum.views ?? 0,
    })),
  };
});
