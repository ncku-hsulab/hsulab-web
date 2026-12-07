import { pickTabs, TAB_COUNT, type TabItem } from "@ncku-hsulab/ui/tab-model";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";
import { visibleGroups, type NavItem, type NavKey } from "./nav";

/**
 * The phone tab bar (DESIGN.md §7): four pages, then 更多. Each member may choose the four; the
 * choice is stored on the member (`workspaceTabs`) and read with the workspace summary, so the
 * bar is right at first paint. Every first-level page may be a tab, most important first: the
 * default bar is the first four this member can open.
 */
export const tabPriority = [
  "home",
  "content",
  "calendar",
  "settings",
  "profile",
  "analytics",
  "system",
  "docs",
  "cli",
] as const satisfies readonly NavKey[];

/**
 * Members without an editor role start without 內容 (2026-12-07): 總覽、行事曆、設定、公開頁.
 * 內容 stays a page they may pick for the bar themselves.
 */
const memberTabPriority = [
  "home",
  "calendar",
  "settings",
  "profile",
  "content",
  "analytics",
  "system",
  "docs",
  "cli",
] as const satisfies readonly TabId[];

/** The order the default bar (and 回復預設順序) fills from, for this member's level. */
export const tabPriorityFor = (level: WebsiteLevel | null): readonly TabId[] =>
  hasLevel(level, "editor") ? tabPriority : memberTabPriority;

export type TabId = (typeof tabPriority)[number];

export const isTabId = (value: string): value is TabId =>
  (tabPriority as readonly string[]).includes(value);

/** A page as the shared tab bar sees it: its key is its ID, its short name the tab's. */
export const toTabItem = (item: NavItem): TabItem => ({
  id: item.key,
  href: item.href,
  label: item.short,
  title: item.label,
  icon: item.icon,
  ...(item.external ? { external: true } : {}),
});

/** The pages this member may have as tabs. */
export const tabCandidates = (level: WebsiteLevel | null) =>
  visibleGroups(level)
    .flatMap((group) => group.items)
    .filter((item) => isTabId(item.key));

/**
 * What may be stored: exactly four different pages this member may open, or none (the default).
 * Anything else is refused, never trimmed.
 */
export function validTabChoice(value: unknown, level: WebsiteLevel | null): TabId[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 0) return [];
  if (value.length !== TAB_COUNT || new Set(value).size !== TAB_COUNT) return null;
  const allowed = new Set(tabCandidates(level).map((item) => item.key));
  return value.every((id) => typeof id === "string" && isTabId(id) && allowed.has(id))
    ? (value as TabId[])
    : null;
}

/**
 * What is stored, as the member may use it now: a choice that no longer fits (a page they lost
 * access to) falls back to the default instead of failing the workspace.
 */
export const storedTabs = (stored: readonly string[], level: WebsiteLevel | null): TabId[] =>
  validTabChoice([...stored], level) ?? [];

/** The bar's tabs and the pages under 更多, for this member. */
export function phoneTabs(chosen: readonly string[], level: WebsiteLevel | null) {
  const available = tabCandidates(level);
  const tabs = pickTabs(chosen, tabPriorityFor(level), available.map(toTabItem));
  const ids = new Set(tabs.map((tab) => tab.id));
  return { tabs, available, others: available.filter((item) => !ids.has(item.key)) };
}
