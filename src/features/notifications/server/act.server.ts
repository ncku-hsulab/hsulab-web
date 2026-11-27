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
