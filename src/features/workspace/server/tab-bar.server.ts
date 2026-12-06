import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import { websiteDb } from "@/server/db.server";
import { storedTabs, validTabChoice, type TabId } from "@/features/workspace/lib/tab-bar";

/** The member's phone tab bar as they may use it now (empty: the default order). */
export async function readTabBar(memberId: string, level: WebsiteLevel | null): Promise<TabId[]> {
  const row = await websiteDb().member.findUnique({
    where: { id: memberId },
    select: { workspaceTabs: true },
  });
  return storedTabs(row?.workspaceTabs ?? [], level);
}

/** Stores four pages this member may open, or none; anything else is refused (null). */
export async function saveTabBar(
  memberId: string,
  level: WebsiteLevel | null,
  value: unknown,
): Promise<TabId[] | null> {
  const tabs = validTabChoice(value, level);
  if (!tabs) return null;
  await websiteDb().member.update({ where: { id: memberId }, data: { workspaceTabs: tabs } });
  return tabs;
}
