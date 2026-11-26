import { createFileRoute } from "@tanstack/react-router";
import { endSession } from "@/features/auth/server/identity.server";

export const Route = createFileRoute("/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (request.headers.get("origin") !== new URL(request.url).origin)
          return new Response("Forbidden", { status: 403 });
        const location = await endSession();
        return new Response(null, {
          status: 303,
          headers: { location, "cache-control": "no-store" },
        });
      },
    },
  },
});
