import { createFileRoute } from "@tanstack/react-router";
import { performAction, rateLimited } from "@/features/notifications/server/act.server";

const headers = {
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};
const reply = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers });
const statusOf = { INVALID: 400, RATE_LIMIT: 429, GONE: 410, FORBIDDEN: 403, FAILED: 409 } as const;

/**
 * A push notification's action button, posted by the workspace service worker with the
 * notification's one-time token. Cookies play no part; see act.server.
 */
export const Route = createFileRoute("/api/notifications/act")({
  server: {
    handlers: {
      // Never a page and never a GET action.
      GET: () =>
        new Response(JSON.stringify({ ok: false, error: "INVALID" }), {
          status: 405,
          headers: { ...headers, allow: "POST" },
        }),
      POST: async ({ request }) => {
        // The proxy's client address; everyone also shares one overall ceiling.
        const client =
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          request.headers.get("x-real-ip") ||
          "direct";
        if (rateLimited("all", 600)) return reply({ ok: false, error: "RATE_LIMIT" }, 429);
        if (!request.headers.get("content-type")?.startsWith("application/json"))
          return reply({ ok: false, error: "INVALID" }, 415);
        const text = await request.text().catch(() => "");
        if (text.length > 1000) return reply({ ok: false, error: "INVALID" }, 413);
        let input: unknown = null;
        try {
          input = JSON.parse(text);
        } catch {
          return reply({ ok: false, error: "INVALID" }, 400);
        }
        try {
          const result = await performAction(input, `client:${client}`);
          return reply(result, result.ok ? 200 : statusOf[result.error]);
        } catch {
          return reply({ ok: false, error: "FAILED" }, 503);
        }
      },
    },
  },
});
