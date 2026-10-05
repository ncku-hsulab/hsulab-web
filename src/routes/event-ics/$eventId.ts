import { createFileRoute } from "@tanstack/react-router";
import { BookingError } from "@/features/booking/server/booking.server";
import { getEventIcs } from "@/features/booking/server/events.server";
import { currentIdentity } from "@/features/auth/server/identity.server";

/** One personal event (with its repeat rule and alerts) as a calendar file. */
export const Route = createFileRoute("/event-ics/$eventId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const identity = await currentIdentity();
        const privateHeaders = { "cache-control": "private, no-store" };
        if (identity?.state === "unavailable")
          return new Response("Unavailable", { status: 503, headers: privateHeaders });
        if (!identity || identity.state !== "authenticated" || !identity.member)
          return new Response("Forbidden", { status: 403, headers: privateHeaders });
        try {
          const content = await getEventIcs(identity.member.id, params.eventId);
          return new Response(content, {
            status: 200,
            headers: {
              "content-type": "text/calendar; charset=utf-8",
              "content-disposition": 'attachment; filename="hsulab-event.ics"',
              "cache-control": "private, no-store",
              "x-content-type-options": "nosniff",
            },
          });
        } catch (error) {
          if (error instanceof BookingError)
            return new Response(error.code, {
              status: error.code === "NOT_FOUND" ? 404 : 409,
              headers: privateHeaders,
            });
          return new Response("Unavailable", { status: 503, headers: privateHeaders });
        }
      },
    },
  },
});
