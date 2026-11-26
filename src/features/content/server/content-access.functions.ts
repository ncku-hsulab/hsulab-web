import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity, hasWebsiteSession } from "@/features/auth/server/identity.server";
import { canEditPost, requireMember } from "@/features/auth/server/permissions.server";
import { websiteDb } from "@/server/db.server";

/**
 * Whether the public post page shows its edit shortcut: editors on every post, members on the
 * blog posts they author. Only a hint; the workspace authorizes the edit itself.
 */
export const getPostEditAccess = createServerFn({ method: "GET" })
  .validator(
    z.strictObject({
      kind: z.enum(["blog", "news"]),
      id: z
        .string()
        .min(8)
        .max(128)
        .regex(/^[A-Za-z0-9_-]+$/),
    }),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    // Visitors never reach the identity service from a public page.
    if (!(await hasWebsiteSession())) return false;
    try {
      const actor = requireMember(await currentIdentity(), (code) => new Error(code));
      if (actor.level === "member" && data.kind !== "blog") return false;
      return await canEditPost(websiteDb(), actor, data.id);
    } catch {
      return false;
    }
  });
