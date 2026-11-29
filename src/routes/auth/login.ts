import { createFileRoute } from "@tanstack/react-router";
import { beginLogin } from "@/features/auth/server/identity.server";

export const Route = createFileRoute("/auth/login")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const destination = await beginLogin(
            url.searchParams.get("returnTo"),
            url.searchParams.get("popup"),
          );
          return new Response(null, {
            status: 303,
            headers: { location: destination.href, "cache-control": "no-store" },
          });
        } catch {
          return new Response(null, {
            status: 303,
            headers: {
              location: "/workspace/access?reason=unavailable",
              "cache-control": "no-store",
            },
          });
        }
      },
    },
  },
});
