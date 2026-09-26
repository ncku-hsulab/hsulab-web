import { createFileRoute } from "@tanstack/react-router";
import { beginLogin } from "../identity.server";

export const Route = createFileRoute("/auth/login")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const destination = await beginLogin(url.searchParams.get("returnTo"));
          return new Response(null, {
            status: 303,
            headers: { location: destination.href, "cache-control": "no-store" },
          });
        } catch {
          return new Response("登入服務暫時無法使用。", {
            status: 503,
            headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
          });
        }
      },
    },
  },
});
