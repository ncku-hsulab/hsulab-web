import { createFileRoute } from "@tanstack/react-router";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { readPhoto, type PhotoKind } from "@/features/members/server/media.server";

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/**
 * Member photos from the private bucket. Only members in the public directory are served to
 * everyone; the member and administrators may also see a hidden member's photo. The URL
 * stays the same across changes, so browsers revalidate with the ETag.
 */
export const Route = createFileRoute("/media/members/$id/$kind")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (params.kind !== "avatar" && params.kind !== "portrait") return notFound();
        const kind: PhotoKind = params.kind;
        if (!/^[A-Za-z0-9_-]{8,128}$/.test(params.id)) return notFound();
        const member = await websiteDb().member.findUnique({
          where: { id: params.id },
          select: { id: true, isListed: true, avatarUpdatedAt: true, portraitUpdatedAt: true },
        });
        const updatedAt = kind === "avatar" ? member?.avatarUpdatedAt : member?.portraitUpdatedAt;
        if (!member || !updatedAt) return notFound();
        if (!member.isListed) {
          const identity = await currentIdentity().catch(() => null);
          const allowed =
            identity?.state === "authenticated" &&
            identity.member &&
            (identity.member.id === member.id || identityLevel(identity) === "admin");
          if (!allowed) return notFound();
        }
        const etag = `"${kind}-${updatedAt.getTime()}"`;
        const cacheControl = member.isListed ? "public, no-cache" : "private, no-cache";
        if (request.headers.get("if-none-match") === etag)
          return new Response(null, {
            status: 304,
            headers: { etag, "cache-control": cacheControl },
          });
        const bytes = await readPhoto(member.id, kind).catch(() => null);
        if (!bytes) return notFound();
        return new Response(Buffer.from(bytes), {
          status: 200,
          headers: {
            "content-type": "image/webp",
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
