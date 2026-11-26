import { createSign } from "node:crypto";
import { z } from "zod";
import {
  fillDays,
  reportWindow,
  type RangeDays,
  type SearchReport,
  type SearchRow,
} from "@/features/analytics/lib/report";

/** Server-only Google Search Console client authenticated as a read-only service account. */

export type SearchConsoleSettings = {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
  /** `sc-domain:hsulab.net` for a Domain property, or a URL-prefix property ending in `/`. */
  siteUrl: string;
};

const accountSchema = z.object({
  client_email: z.email(),
  private_key: z.string().includes("PRIVATE KEY"),
  token_uri: z.url().optional(),
});
const siteSchema = z.union([
  z.string().regex(/^sc-domain:[a-z0-9.-]+$/i),
  z.url().regex(/^https?:\/\/.+\/$/),
]);

export function searchConsoleSettings(env: {
  GSC_SERVICE_ACCOUNT_JSON?: string;
  GSC_SITE_URL?: string;
}): SearchConsoleSettings | { missing: string[] } {
  const missing: string[] = [];
  let account: z.infer<typeof accountSchema> | null = null;
  const raw = env.GSC_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    try {
      // The key file as-is, or base64 of it for stores that dislike multi-line values.
      const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
      account = accountSchema.parse(JSON.parse(text));
    } catch {
      account = null;
    }
  }
  if (!account) missing.push("GSC_SERVICE_ACCOUNT_JSON");
  const site = siteSchema.safeParse(env.GSC_SITE_URL?.trim());
  if (!site.success) missing.push("GSC_SITE_URL");
  if (!account || !site.success) return { missing };
  return {
    clientEmail: account.client_email,
    privateKey: account.private_key,
    tokenUri: account.token_uri ?? "https://oauth2.googleapis.com/token",
    siteUrl: site.data,
  };
}

const timeout = 8_000;
const scope = "https://www.googleapis.com/auth/webmasters.readonly";
const api = "https://searchconsole.googleapis.com/webmasters/v3/sites";
const tokenSchema = z.object({ access_token: z.string().min(1), expires_in: z.number() });
const rowsSchema = z.object({
  rows: z
    .array(
      z.object({
        keys: z.array(z.string()).optional(),
        clicks: z.number(),
        impressions: z.number(),
        ctr: z.number(),
        position: z.number(),
      }),
    )
    .optional(),
});
const sitemapsSchema = z.object({
  sitemap: z
    .array(
      z.object({
        path: z.string(),
        lastDownloaded: z.string().optional(),
        isPending: z.boolean().optional(),
        errors: z.coerce.number().optional(),
        warnings: z.coerce.number().optional(),
        contents: z
          .array(z.object({ type: z.string().optional(), submitted: z.coerce.number().optional() }))
          .optional(),
      }),
    )
    .optional(),
});

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/** RS256 service-account assertion (RFC 7523), signed with the key from the secret. */
export function assertion(settings: SearchConsoleSettings, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: settings.clientEmail,
      scope,
      aud: settings.tokenUri,
      iat,
      exp: iat + 3600,
    }),
  );
  const signature = createSign("RSA-SHA256")
    .update(`${header}.${claims}`)
    .sign(settings.privateKey, "base64url");
  return `${header}.${claims}.${signature}`;
}

let access: { key: string; expires: number; token: Promise<string> } | null = null;

async function requestToken(settings: SearchConsoleSettings) {
  const response = await fetch(settings.tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: assertion(settings),
    }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`Google token request failed (${response.status})`);
  return tokenSchema.parse(await response.json());
}

function accessToken(settings: SearchConsoleSettings): Promise<string> {
  const key = `${settings.clientEmail}\n${settings.tokenUri}`;
  if (access?.key === key && access.expires > Date.now()) return access.token;
  const requested = requestToken(settings);
  const entry = {
    key,
    expires: Date.now() + 50 * 60_000,
    token: requested.then((body) => body.access_token),
  };
  void requested.then(
    (body) => {
      entry.expires = Date.now() + Math.max(0, body.expires_in - 60) * 1000;
    },
    () => {
      if (access === entry) access = null;
    },
  );
  access = entry;
  return entry.token;
}

async function call(settings: SearchConsoleSettings, path: string, body?: unknown) {
  const response = await fetch(`${api}/${encodeURIComponent(settings.siteUrl)}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${await accessToken(settings)}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  // 403: the service account has not been added to this property yet.
  if (!response.ok) throw new Error(`Search Console ${path} failed (${response.status})`);
  return response.json();
}

const toRow = (row: NonNullable<z.infer<typeof rowsSchema>["rows"]>[number]): SearchRow => ({
  key: row.keys?.[0] ?? "",
  clicks: row.clicks,
  impressions: row.impressions,
  ctr: row.ctr,
  position: row.position,
});

export async function searchReport(
  settings: SearchConsoleSettings,
  days: RangeDays,
  now = Date.now(),
): Promise<SearchReport> {
  const window = reportWindow(days, now);
  const range = { startDate: window.days[0], endDate: window.days.at(-1), dataState: "all" };
  const query = async (dimensions: string[], rowLimit: number) =>
    (
      rowsSchema.parse(
        await call(settings, "/searchAnalytics/query", { ...range, dimensions, rowLimit }),
      ).rows ?? []
    ).map(toRow);
  const [totals, daily, queries, pages, sitemaps] = await Promise.all([
    query([], 1),
    query(["date"], days),
    query(["query"], 10),
    query(["page"], 10),
    // Sitemap status is a bonus; analytics still shows when this one call fails.
    call(settings, "/sitemaps")
      .then((value) => sitemapsSchema.parse(value).sitemap ?? [])
      .catch(() => []),
  ]);
  return {
    days,
    totals: totals[0]
      ? {
          clicks: totals[0].clicks,
          impressions: totals[0].impressions,
          ctr: totals[0].ctr,
          position: totals[0].position,
        }
      : { clicks: 0, impressions: 0, ctr: 0, position: 0 },
    daily: fillDays(
      window.days,
      daily.map((row) => ({
        day: row.key,
        values: { clicks: row.clicks, impressions: row.impressions },
      })),
      ["clicks", "impressions"],
    ),
    queries,
    pages,
    sitemaps: sitemaps.map((sitemap) => ({
      path: sitemap.path,
      lastDownloaded: sitemap.lastDownloaded ?? null,
      isPending: sitemap.isPending ?? false,
      errors: sitemap.errors ?? 0,
      warnings: sitemap.warnings ?? 0,
      submitted: (sitemap.contents ?? []).reduce((sum, item) => sum + (item.submitted ?? 0), 0),
    })),
  };
}
