import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { WORKSPACE_TOUR_VERSION } from "@/features/tour/lib/tour-version";
import { saveTourVersion } from "./tour-progress.server";

/**
 * Marks the current workspace tour revision as finished or closed for the signed-in member.
 * The member comes from the verified session, never from the request body.
 */
export const saveWorkspaceTourFn = createServerFn({ method: "POST" })
  .validator(z.object({ version: z.number().int().positive().max(1000) }).strict())
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const identity = await currentIdentity();
    if (identity?.state !== "authenticated" || !identity.member)
      return { ok: false as const, error: "FORBIDDEN" as const };
    // Another tab may still run an older or newer build; only this revision is recorded.
    if (data.version !== WORKSPACE_TOUR_VERSION)
      return { ok: false as const, error: "STALE" as const };
    try {
      await saveTourVersion(identity.member.id, data.version);
      return { ok: true as const };
    } catch {
      return { ok: false as const, error: "UNAVAILABLE" as const };
    }
  });
