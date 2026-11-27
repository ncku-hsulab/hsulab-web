import { createFileRoute } from "@tanstack/react-router";
import { readObject } from "@/features/members/server/media.server";
import { readSiteSeo, SHARE_IMAGE_KEY } from "@/features/site/server/site-seo.server";

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/**
 * The uploaded share preview image (og:image). Its URL carries the upload time (`?v=`), so a
 * new upload is a new URL for link-preview caches; this address answers only while an upload
 * replaces the default image.
 */
export const Route = createFileRoute("/media/site/share-image")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { shareImage } = await readSiteSeo();
        if (!shareImage.custom) return notFound();
        const version = new URL(shareImage.path, "https://site.invalid").searchParams.get("v");
        const etag = `"share-${version}"`;
        const cacheControl = "public, max-age=300";
        if (request.headers.get("if-none-match") === etag)
          return new Response(null, {
            status: 304,
            headers: { etag, "cache-control": cacheControl },
          });
        const bytes = await readObject(SHARE_IMAGE_KEY).catch(() => null);
        if (!bytes) return notFound();
        return new Response(Buffer.from(bytes), {
          status: 200,
          headers: {
            "content-type": "image/jpeg",
            "cache-control": cacheControl,
            etag,
            "x-content-type-options": "nosniff",
            "content-security-policy": "default-src 'none'",
          },
        });
      },
    },
  },
});
