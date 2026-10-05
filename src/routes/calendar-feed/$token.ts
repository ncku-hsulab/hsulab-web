import { createFileRoute } from "@tanstack/react-router";
import { calendarFeedIcs } from "@/features/booking/server/calendar-feed.server";

/**
 * A member's private subscription (webcal://…/calendar-feed/<token>.ics). Calendar apps
 * fetch it without cookies, so the unguessable token is the credential. Unknown and
 * revoked tokens look the same, and responses are never cached by shared caches.
 */
export const Route = createFileRoute("/calendar-feed/$token")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const headers = {
          "cache-control": "private, max-age=300",
          "x-content-type-options": "nosniff",
          "x-robots-tag": "noindex, nofollow",
          "referrer-policy": "no-referrer",
        };
        try {
          const content = await calendarFeedIcs(params.token.replace(/\.ics$/, ""));
          if (!content) return new Response("Not found", { status: 404, headers });
          return new Response(content, {
            status: 200,
            headers: {
              ...headers,
              "content-type": "text/calendar; charset=utf-8",
              "content-disposition": 'inline; filename="hsulab.ics"',
            },
          });
        } catch {
          return new Response("Unavailable", { status: 503, headers });
        }
      },
    },
  },
});
