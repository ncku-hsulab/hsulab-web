import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { hasLevel } from "@/features/auth/lib/website-level";
import { type SearchReport, type TrafficReport } from "@/features/analytics/lib/report";
import { cached } from "./cache.server";
import { searchConsoleSettings, searchReport } from "./search-console.server";
import { trafficReport, umamiSettings } from "./umami.server";

/** Editor and administrator reads of Umami traffic and Search Console data; never writes. */

export type ReportResult<T> =
  | { state: "ready"; report: T }
  | { state: "unconfigured"; missing: string[] }
  | { state: "unavailable" }
  | { state: "forbidden" };

const input = z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]) });
const ttl = 5 * 60_000;

// Provider errors name only the call and status; credentials never appear in them.
const reason = (error: unknown) =>
  error instanceof Error ? error.message.slice(0, 200) : "unknown";

async function authorized() {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  return hasLevel(identityLevel(identity), "editor");
}

export const getTrafficReport = createServerFn({ method: "GET" })
  .validator(input)
  .handler(async ({ data }): Promise<ReportResult<TrafficReport>> => {
    if (!(await authorized())) return { state: "forbidden" };
    const settings = umamiSettings(process.env);
    if ("missing" in settings) return { state: "unconfigured", missing: settings.missing };
    try {
      const key = `umami:${settings.url}:${settings.websiteId}:${data.days}`;
      return {
        state: "ready",
        report: await cached(key, ttl, () => trafficReport(settings, data.days)),
      };
    } catch (error) {
      console.error("Website analytics: Umami report unavailable:", reason(error));
      return { state: "unavailable" };
    }
  });

export const getSearchReport = createServerFn({ method: "GET" })
  .validator(input)
  .handler(async ({ data }): Promise<ReportResult<SearchReport>> => {
    if (!(await authorized())) return { state: "forbidden" };
    const settings = searchConsoleSettings(process.env);
    if ("missing" in settings) return { state: "unconfigured", missing: settings.missing };
    try {
      // Search Console updates a few times a day; a longer reuse spares its quota.
      const key = `gsc:${settings.siteUrl}:${data.days}`;
      return {
        state: "ready",
        report: await cached(key, 3 * ttl, () => searchReport(settings, data.days)),
      };
    } catch (error) {
      console.error("Website analytics: Search Console report unavailable:", reason(error));
      return { state: "unavailable" };
    }
  });
