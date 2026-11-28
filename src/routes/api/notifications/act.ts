import { createFileRoute } from "@tanstack/react-router";
import { getRequestIP } from "@tanstack/react-start/server";
import { actResponse } from "@/features/notifications/server/act.server";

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
          headers: {
            "cache-control": "no-store",
            "content-type": "application/json; charset=utf-8",
            "x-content-type-options": "nosniff",
            "x-robots-tag": "noindex, nofollow",
            allow: "POST",
          },
        }),
      // Per-client limits key on the address the server observed, never X-Forwarded-For:
      // getRequestIP() without options reads Request.ip, which deploy/server.mjs sets.
      POST: ({ request }) => actResponse(request, getRequestIP()),
    },
  },
});
