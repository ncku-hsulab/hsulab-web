import { z } from "zod";
import {
  fillDays,
  reportWindow,
  trafficStats,
  type RangeDays,
  type Ranked,
  type TrafficReport,
} from "@/features/analytics/lib/report";

/** Server-only client for a self-hosted Umami 3 API, read with a view-only Umami user. */

export type UmamiSettings = { url: string; username: string; password: string; websiteId: string };

const required = [
  "UMAMI_API_URL",
  "UMAMI_API_USERNAME",
  "UMAMI_API_PASSWORD",
  "UMAMI_WEBSITE_ID",
] as const;

export function umamiSettings(
  env: Partial<Record<(typeof required)[number], string>>,
): UmamiSettings | { missing: string[] } {
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length) return { missing };
  let url: URL;
  try {
    url = new URL(env.UMAMI_API_URL!.trim());
  } catch {
    return { missing: ["UMAMI_API_URL"] };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { missing: ["UMAMI_API_URL"] };
  return {
    url: url.href.replace(/\/$/, ""),
    username: env.UMAMI_API_USERNAME!.trim(),
    password: env.UMAMI_API_PASSWORD!,
    websiteId: env.UMAMI_WEBSITE_ID!.trim(),
  };
}

const timeout = 8_000;
// Counts may arrive as numeric strings (PostgreSQL bigint); coerce, then require a real count.
export const count = z.coerce.number().pipe(z.number().nonnegative());
export const totals = z.object({
  pageviews: count,
  visitors: count,
  visits: count,
  bounces: count,
  totaltime: count,
});
export const statsSchema = totals.extend({ comparison: totals });
export const series = z.array(z.object({ x: z.string(), y: count }));
export const pageviewsSchema = z.object({ pageviews: series, sessions: series });
export const metricsSchema = z.array(z.object({ x: z.string().nullable(), y: count }));
const loginSchema = z.object({ token: z.string().min(1) });

let session: { key: string; token: Promise<string> } | null = null;

async function login(settings: UmamiSettings): Promise<string> {
  const response = await fetch(`${settings.url}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: settings.username, password: settings.password }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`Umami login failed (${response.status})`);
  return loginSchema.parse(await response.json()).token;
}

function token(settings: UmamiSettings, renew = false): Promise<string> {
  const key = `${settings.url}\n${settings.username}\n${settings.password}`;
  if (!renew && session?.key === key) return session.token;
  const entry = { key, token: login(settings) };
  session = entry;
  entry.token.catch(() => {
    if (session === entry) session = null;
  });
  return entry.token;
}

/** One read of the website's API; `path` is under `/api/websites/<id>` unless it is absolute. */
export async function get(
  settings: UmamiSettings,
  path: string,
  params: Record<string, string | number>,
): Promise<unknown> {
  const site = encodeURIComponent(settings.websiteId);
  const url = new URL(
    path.startsWith("/api/")
      ? `${settings.url}${path.replace("{websiteId}", site)}`
      : `${settings.url}/api/websites/${site}${path}`,
  );
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  for (const renew of [false, true]) {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${await token(settings, renew)}`,
      },
      signal: AbortSignal.timeout(timeout),
    });
    // Tokens end when Umami restarts or the password changes; sign in again once.
    if (response.status === 401 && !renew) continue;
    if (!response.ok) throw new Error(`Umami ${path} failed (${response.status})`);
    return response.json();
  }
  throw new Error(`Umami ${path} unauthorized`);
}

export const ranked = (rows: z.infer<typeof metricsSchema>): Ranked[] =>
  rows.map((row) => ({ label: row.x ?? "", value: row.y }));

export async function trafficReport(
  settings: UmamiSettings,
  days: RangeDays,
  now = Date.now(),
): Promise<TrafficReport> {
  const window = reportWindow(days, now);
  const range = { startAt: window.startAt, endAt: window.endAt };
  const [stats, pageviews] = await Promise.all([
    get(settings, "/stats", range).then((value) => statsSchema.parse(value)),
    get(settings, "/pageviews", { ...range, unit: "day", timezone: "Asia/Taipei" }).then((value) =>
      pageviewsSchema.parse(value),
    ),
  ]);
  return {
    days,
    stats: trafficStats(stats),
    previous: trafficStats(stats.comparison),
    daily: fillDays(
      window.days,
      [
        ...pageviews.pageviews.map((point) => ({ day: point.x, values: { pageviews: point.y } })),
        ...pageviews.sessions.map((point) => ({ day: point.x, values: { visitors: point.y } })),
      ],
      ["pageviews", "visitors"],
    ),
  };
}
