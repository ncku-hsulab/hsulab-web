import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { saveTabBar } from "./tab-bar.server";

/**
 * 編輯分頁列's 完成: the member's four tabs, or none for the default order. The server checks
 * them against the pages this member may open now; a UI preference, so it has no /api/v1
 * operation (the CLI has no tab bar).
 */
export const saveTabBarFn = createServerFn({ method: "POST" })
  .validator(z.object({ tabs: z.array(z.string().max(32)).max(8) }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const identity = await currentIdentity();
    if (identity?.state !== "authenticated" || !identity.member)
      return { ok: false as const, error: "SIGNED_OUT" as const };
    const tabs = await saveTabBar(identity.member.id, identityLevel(identity), data.tabs);
    return tabs ? { ok: true as const, tabs } : { ok: false as const, error: "INVALID" as const };
  });
