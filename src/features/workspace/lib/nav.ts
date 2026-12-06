import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  CircleUserRound,
  FileText,
  FlaskConical,
  History,
  LayoutDashboard,
  Megaphone,
  Newspaper,
  Search,
  Settings2,
  SquarePen,
  SquareTerminal,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Crumb } from "@ncku-hsulab/ui/breadcrumbs";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";

export type NavKey =
  | "home"
  | "calendar"
  | "profile"
  | "settings"
  | "content"
  | "blog"
  | "news"
  | "page"
  | "publications"
  | "system"
  | "members"
  | "activity"
  | "analytics"
  | "seo"
  | "cli"
  | "cli-content"
  | "cli-publications"
  | "docs"
  | "docs-topic";

export type NavItem = {
  key: NavKey;
  label: string;
  /** Short label for the mobile tab bar. */
  short: string;
  icon: LucideIcon;
  href: string;
  badge?: "pending" | "drafts";
  /** Lowest website level that may open it; defaults to every member. */
  minLevel?: WebsiteLevel;
  /** One line under the label in the phone's 「更多」 sheet. */
  description?: string;
};

export type NavGroup = { label: string; items: NavItem[] };

/** First-level pages only; the rest are reached from a list on their parent page. */
export const navGroups: NavGroup[] = [
  {
    label: "個人",
    items: [
      { key: "home", label: "總覽", short: "總覽", icon: LayoutDashboard, href: "/workspace" },
      {
        key: "calendar",
        label: "行事曆與預約",
        short: "行事曆",
        icon: CalendarDays,
        href: "/workspace/calendar",
        badge: "pending",
      },
      {
        key: "profile",
        label: "我的公開頁",
        short: "公開頁",
        icon: CircleUserRound,
        href: "/workspace/profile",
      },
      {
        key: "settings",
        label: "個人設定",
        short: "設定",
        icon: UserCog,
        href: "/workspace/settings",
        description: "通知、裝置權限與行事曆偏好",
      },
    ],
  },
  {
    label: "管理",
    items: [
      {
        key: "content",
        label: "內容",
        short: "內容",
        icon: SquarePen,
        href: "/workspace/publish",
        badge: "drafts",
      },
      {
        // 2026-11-28: every member may read the site's traffic, so it has its own entry.
        key: "analytics",
        label: "網站分析",
        short: "分析",
        icon: ChartColumn,
        href: "/workspace/analytics",
        description: "網站流量與 Google 搜尋表現",
      },
      {
        key: "system",
        label: "系統",
        short: "系統",
        icon: Settings2,
        href: "/workspace/system",
        description: "成員、操作紀錄與搜尋分享設定",
        minLevel: "admin",
      },
    ],
  },
  {
    label: "工具",
    items: [
      {
        key: "cli",
        label: "hsulab-cli",
        short: "命令列",
        icon: SquareTerminal,
        href: "/workspace/cli",
        description: "在終端機寫內容",
      },
      {
        key: "docs",
        label: "說明",
        short: "說明",
        icon: BookOpen,
        href: "/workspace/docs",
        description: "功能說明與操作方式",
      },
    ],
  },
];

/** Second-level pages, listed on their parent page. */
export const subPages: NavItem[] = [
  {
    key: "blog",
    label: "部落格",
    short: "部落格",
    icon: Newspaper,
    href: "/workspace/content?kind=blog",
  },
  {
    key: "news",
    label: "最新消息",
    short: "消息",
    icon: Megaphone,
    href: "/workspace/content?kind=news",
    minLevel: "editor",
  },
  {
    key: "page",
    label: "自訂頁面",
    short: "頁面",
    icon: FileText,
    href: "/workspace/content?kind=page",
    minLevel: "editor",
  },
  {
    key: "publications",
    label: "研究與成果",
    short: "成果",
    icon: FlaskConical,
    href: "/workspace/publications",
  },
  {
    key: "members",
    label: "成員與帳號",
    short: "成員",
    icon: Users,
    href: "/workspace/members",
    minLevel: "admin",
  },
  {
    key: "activity",
    label: "操作紀錄",
    short: "紀錄",
    icon: History,
    href: "/workspace/activity",
    minLevel: "admin",
  },
  {
    key: "cli-content",
    label: "撰寫文章與頁面",
    short: "文章",
    icon: FileText,
    href: "/workspace/cli/content",
  },
  {
    key: "cli-publications",
    label: "研究成果",
    short: "成果",
    icon: FlaskConical,
    href: "/workspace/cli/publications",
  },
  {
    // One 說明 topic; the phone's top bar shows the topic's own title.
    key: "docs-topic",
    label: "說明",
    short: "說明",
    icon: BookOpen,
    href: "/workspace/docs",
  },
  {
    key: "seo",
    label: "搜尋與分享",
    short: "搜尋",
    icon: Search,
    href: "/workspace/seo",
    minLevel: "admin",
  },
];

export const parentOf: Partial<Record<NavKey, NavKey>> = {
  blog: "content",
  news: "content",
  page: "content",
  publications: "content",
  members: "system",
  activity: "system",
  seo: "system",
  "cli-content": "cli",
  "cli-publications": "cli",
  "docs-topic": "docs",
};

const allItems = [...navGroups.flatMap((group) => group.items), ...subPages];
export const navItem = (key: NavKey) => allItems.find((item) => item.key === key)!;

/** The first-level entry a page belongs to: itself, or its parent. */
export const sectionOf = (key: NavKey): NavKey => parentOf[key] ?? key;

/** Keep the route path and its search params separate for TanStack Link. */
export function workspaceLinkProps(href: string) {
  const query = href.indexOf("?");
  return query < 0
    ? { to: href, preload: "intent" as const }
    : {
        to: href.slice(0, query),
        preload: "intent" as const,
        search: Object.fromEntries(new URLSearchParams(href.slice(query + 1))),
      };
}

/** Resolve the active page from the current location. */
export function activeNavKey(pathname: string, search: string): NavKey {
  const path = pathname.replace(/\/$/, "");
  if (path === "/workspace/content") {
    const kind = new URLSearchParams(search).get("kind");
    return kind === "news" || kind === "page" ? kind : "blog";
  }
  const segment = path.split("/")[2];
  if (segment === "publish") return "content";
  if (segment === "docs") return path.split("/")[3] ? "docs-topic" : "docs";
  if (segment === "cli") {
    const sub = path.split("/")[3];
    if (sub === "content") return "cli-content";
    if (sub === "publications") return "cli-publications";
  }
  const keys: NavKey[] = [
    "calendar",
    "profile",
    "settings",
    "publications",
    "system",
    "members",
    "activity",
    "analytics",
    "seo",
    "cli",
  ];
  return keys.find((key) => key === segment) ?? "home";
}

export const canOpen = (item: NavItem, level: WebsiteLevel | null) =>
  hasLevel(level, item.minLevel ?? "member");

/** The phone tab bar's own tabs, in order; the other first-level pages go under 「更多」. */
export const phoneTabKeys: readonly NavKey[] = ["home", "content", "calendar", "settings"];
/** Up to this many pages fit the bar as tabs, without 「更多」. */
const phoneTabLimit = 5;

/**
 * What a phone shows for this level: the tabs, and the rest grouped as in the sidebar for
 * the 「更多」 sheet (empty when everything fits the bar).
 */
export function phoneNav(level: WebsiteLevel | null) {
  const groups = visibleGroups(level);
  const items = groups.flatMap((group) => group.items);
  const main = (item: NavItem) => phoneTabKeys.includes(item.key);
  if (items.length <= phoneTabLimit)
    return {
      tabs: [...items.filter(main), ...items.filter((item) => !main(item))],
      more: [] as NavGroup[],
    };
  return {
    tabs: phoneTabKeys.flatMap((key) => items.filter((item) => item.key === key)),
    more: groups
      .map((group) => ({ ...group, items: group.items.filter((item) => !main(item)) }))
      .filter((group) => group.items.length > 0),
  };
}

/** First-level groups with only the pages this level may open; empty groups are dropped. */
export function visibleGroups(level: WebsiteLevel | null) {
  return navGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => canOpen(item, level)) }))
    .filter((group) => group.items.length > 0);
}

/**
 * A page's breadcrumbs for `PageHeader` (wide screens show them; phones take the parent as the
 * nav bar's back link): its first-level page, then itself. First-level pages have none.
 */
export function crumbsFor(key: NavKey, title?: string): Crumb[] | undefined {
  const parent = parentOf[key];
  if (!parent) return undefined;
  const { label, href } = navItem(parent);
  const self = navItem(key);
  return [
    { label, href },
    { label: title ?? self.label, href: self.href },
  ];
}
