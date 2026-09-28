import { createFileRoute } from "@tanstack/react-router";
import { publicSiteOrigin } from "@/features/site/server/sitemap.server";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: () => {
        try {
          const origin = publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
          return new Response(
            `User-agent: *\nDisallow: /auth/\nDisallow: /workspace\nDisallow: /booking-ics/\nSitemap: ${origin}/sitemap.xml\n`,
            { headers: { "content-type": "text/plain; charset=utf-8" } },
          );
        } catch {
          return new Response("User-agent: *\nDisallow: /\n", {
            status: 503,
            headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
          });
        }
      },
    },
  },
});
