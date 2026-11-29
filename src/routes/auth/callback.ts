import { createFileRoute } from "@tanstack/react-router";
import { completeLogin, loginCallbackReason } from "@/features/auth/server/identity.server";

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
        } catch (error) {
          return new Response(null, {
            status: 303,
            headers: {
              location: `/workspace/access?reason=${loginCallbackReason(error)}`,
              "cache-control": "no-store",
            },
          });
        }
      },
    },
  },
});
