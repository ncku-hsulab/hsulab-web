import { createFileRoute } from "@tanstack/react-router";
import { BookingError, getBookingIcs } from "@/features/booking/server/booking.server";
import { currentIdentity } from "@/features/auth/server/identity.server";

export const Route = createFileRoute("/booking-ics/$bookingId")({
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
          const content = await getBookingIcs({
            bookingId: params.bookingId,
            memberId: identity.member.id,
          });
          return new Response(content, {
            status: 200,
            headers: {
              "content-type": "text/calendar; charset=utf-8",
              "content-disposition": 'attachment; filename="hsulab-booking.ics"',
              "cache-control": "private, no-store",
              "x-content-type-options": "nosniff",
            },
          });
        } catch (error) {
          if (error instanceof BookingError)
            return new Response(error.code, {
              status: error.code === "NOT_FOUND" ? 404 : error.code === "FORBIDDEN" ? 403 : 409,
              headers: privateHeaders,
            });
          return new Response("Unavailable", { status: 503, headers: privateHeaders });
        }
      },
    },
  },
});
