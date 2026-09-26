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
          return new Response("登入無法完成，請回到工作區重新嘗試。", {
            status: 400,
            headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
          });
        }
      },
    },
  },
});
