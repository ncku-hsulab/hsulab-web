import { createFileRoute } from "@tanstack/react-router";
import { completeLogin } from "../identity.server";

export const Route = createFileRoute("/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const returnPath = await completeLogin(new URL(request.url));
          return new Response(null, {
            status: 303,
            headers: { location: returnPath, "cache-control": "no-store" },
          });
        } catch {
          return new Response(null, {
            status: 303,
            headers: { location: "/access?reason=login-failed", "cache-control": "no-store" },
          });
        }
      },
    },
  },
});
