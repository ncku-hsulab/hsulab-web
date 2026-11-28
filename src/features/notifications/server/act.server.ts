import { z } from "zod";
import { spendActionToken } from "./action-tokens.server";
import { topicOf } from "./catalog.server";

/**
 * POST /api/notifications/act: a push notification's action button (e.g. 接受). The
 * one-time token in the payload is the only credential — no cookies, so cross-site
 * request forgery has nothing to ride on. The server spends the token, then re-checks the
 * recipient, the subject and its state through the topic's own authorization before the
 * action's executor (which checks once more, atomically) runs.
 */

export const actRequest = z.strictObject({
  token: z.string().min(1).max(100),
  action: z.string().regex(/^[a-z_]{1,40}$/),
});

export type ActResult =
  | { ok: true; title: string; url: string }
  | { ok: false; error: "INVALID" | "RATE_LIMIT" | "GONE" | "FORBIDDEN" | "FAILED"; url?: string };

// Per client address, a small fixed window: tokens are unguessable, this only bounds
// load from guessing and from a misbehaving client.
const window = 10 * 60_000;
const perWindow = 30;
const hits = new Map<string, { until: number; count: number }>();

export function rateLimited(key: string, limit = perWindow, now = Date.now()) {
  const entry = hits.get(key);
  if (!entry || entry.until <= now) {
    if (hits.size > 10_000) hits.clear();
    hits.set(key, { until: now + window, count: 1 });
    return false;
  }
  entry.count++;
  return entry.count > limit;
}

export async function performAction(input: unknown, client: string): Promise<ActResult> {
  if (rateLimited(client)) return { ok: false, error: "RATE_LIMIT" };
  const parsed = actRequest.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID" };
  const { token, action } = parsed.data;
  const spent = await spendActionToken(token, action);
  // Unknown, used, expired and not-allowed tokens all look the same.
  if (!spent) return { ok: false, error: "GONE" };
  const topic = topicOf(spent.topic);
  const declared = topic?.actions?.[action];
  if (!topic || !declared) return { ok: false, error: "GONE" };
  const url = spent.url;
  // The token outlives the session it was sent under: an unbound or revoked account loses it.
  if (!spent.recipientActive) return { ok: false, error: "FORBIDDEN", url };
  const context = {
    recipientId: spent.recipientId,
    subject: { type: spent.subjectType, id: spent.subjectId },
  };
  if (!(await declared.authorize(context))) return { ok: false, error: "FORBIDDEN", url };
  try {
    await declared.run(context);
  } catch {
    return { ok: false, error: "FAILED", url };
  }
  return { ok: true, title: declared.done, url };
}

const replyHeaders = {
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};
const reply = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: replyHeaders });
const statusOf = { INVALID: 400, RATE_LIMIT: 429, GONE: 410, FORBIDDEN: 403, FAILED: 409 } as const;
/** Largest request body this endpoint reads; a token and an action name fit easily. */
export const maxActBodyBytes = 1000;

/** The body as text, or null once it passes `limit` bytes (never buffered beyond that). */
export async function readLimitedText(request: Request, limit: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (!Number.isFinite(declared) || declared > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * The HTTP side of POST /api/notifications/act. `clientAddress` is the address the server
 * itself observed (deploy/server.mjs sets it from the TCP peer, or from the trusted local
 * proxy's report), never a header the client chose.
 */
export async function actResponse(request: Request, clientAddress: string | undefined) {
  if (rateLimited("all", 600)) return reply({ ok: false, error: "RATE_LIMIT" }, 429);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return reply({ ok: false, error: "INVALID" }, 415);
  const text = await readLimitedText(request, maxActBodyBytes).catch(() => "");
  if (text === null) return reply({ ok: false, error: "INVALID" }, 413);
  let input: unknown = null;
  try {
    input = JSON.parse(text);
  } catch {
    return reply({ ok: false, error: "INVALID" }, 400);
  }
  try {
    const result = await performAction(input, `client:${clientAddress || "direct"}`);
    return reply(result, result.ok ? 200 : statusOf[result.error]);
  } catch {
    return reply({ ok: false, error: "FAILED" }, 503);
  }
}
