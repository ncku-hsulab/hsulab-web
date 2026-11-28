import { createFileRoute } from "@tanstack/react-router";
import { endSession } from "@/features/auth/server/identity.server";
import { sameOriginRequest } from "@/features/auth/lib/same-origin";

export const Route = createFileRoute("/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOriginRequest(request)) return new Response("Forbidden", { status: 403 });
        const form = await request.formData().catch(() => null);
        const endpoint = form?.get("pushEndpoint");
        const location = await endSession(
          typeof endpoint === "string" && endpoint.length <= 2000 ? endpoint : null,
        );
        return new Response(null, {
          status: 303,
          headers: { location, "cache-control": "no-store" },
        });
      },
    },
  },
});
