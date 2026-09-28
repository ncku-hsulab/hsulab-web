import { createFileRoute } from "@tanstack/react-router";
import {
  publicSiteOrigin,
  publishedSitemapEntries,
  renderSitemap,
} from "@/features/site/server/sitemap.server";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const origin = publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
          const xml = renderSitemap(origin, await publishedSitemapEntries());
          return new Response(xml, {
            headers: {
              "content-type": "application/xml; charset=utf-8",
              "cache-control": "public, max-age=300",
              "x-content-type-options": "nosniff",
            },
          });
        } catch {
          console.error("Website sitemap unavailable");
          return new Response("Sitemap unavailable", {
            status: 503,
            headers: { "cache-control": "no-store" },
          });
        }
      },
    },
  },
});
