import { createFileRoute } from "@tanstack/react-router";
import { ID_PATTERN } from "@/lib/ids";
import { readObject } from "@/server/object-storage.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { contentImageAccess } from "@/features/rich-text/server/content-images.server";

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/**
 * Images in rich-text bodies, from the private bucket. Served to everyone while a public item
 * uses the image (shared caches may keep it briefly); otherwise only to the people who may
 * edit or read an item using it, or to its uploader before it is used. The bytes behind an id
 * never change, so the id is the ETag.
 */
export const Route = createFileRoute("/media/content/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!ID_PATTERN.test(params.id)) return notFound();
        // Public images must load without the identity service; ask it only when needed.
        let access = await contentImageAccess(params.id, null);
        if (!access) {
          const identity = await currentIdentity().catch(() => null);
          const level = identityLevel(identity);
          if (identity?.state !== "authenticated" || !identity.member || !level) return notFound();
          access = await contentImageAccess(params.id, { memberId: identity.member.id, level });
          if (!access) return notFound();
        }
        const etag = `"${params.id}"`;
        const cacheControl = access.public
          ? // Short: an unpublished post must drop out of shared caches within a minute.
            "public, max-age=60, stale-while-revalidate=60"
          : "private, no-cache";
        if (request.headers.get("if-none-match") === etag)
          return new Response(null, {
            status: 304,
            headers: { etag, "cache-control": cacheControl, vary: "Cookie" },
          });
        const bytes = await readObject(access.storageKey).catch(() => null);
        if (!bytes) return notFound();
        return new Response(Buffer.from(bytes), {
          status: 200,
          headers: {
            "content-type": "image/webp",
            "cache-control": cacheControl,
            etag,
            vary: "Cookie",
            "x-content-type-options": "nosniff",
            "content-security-policy": "default-src 'none'",
            "cross-origin-resource-policy": "same-origin",
          },
        });
      },
    },
  },
});
