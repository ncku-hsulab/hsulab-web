import { createFileRoute } from "@tanstack/react-router";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { eventStreamResponse, lastEventId, realtimeHub } from "@/server/realtime/stream.server";

const refuse = (status: number, error: string) =>
  new Response(JSON.stringify({ ok: false, error }), {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
    },
  });

/**
 * `GET /api/events`: the signed-in member's realtime events as Server-Sent Events (see
 * docs/realtime.md). The workspace's own pages only: same origin, the session cookie; each
 * event is filtered for the member on the server and says only what changed.
 */
export const Route = createFileRoute("/api/events")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (request.headers.get("authorization")) return refuse(401, "BEARER_NOT_ALLOWED");
        const site = request.headers.get("sec-fetch-site");
        const origin = request.headers.get("origin");
        if ((site && site !== "same-origin") || (origin && origin !== new URL(request.url).origin))
          return refuse(403, "INVALID_ORIGIN");
        const identity = await currentIdentity();
        if (identity?.state === "unavailable") return refuse(503, "UNAVAILABLE");
        if (identity?.state !== "authenticated" || !identity.member)
          return refuse(401, "SIGNED_OUT");
        const hub = realtimeHub();
        if (!hub) return refuse(503, "UNAVAILABLE");
        return eventStreamResponse(hub, identity.member.id, lastEventId(request));
      },
    },
  },
});
