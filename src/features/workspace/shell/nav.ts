import {
  CalendarDays,
  CircleUserRound,
  FileText,
  FlaskConical,
  LayoutDashboard,
  Megaphone,
  Newspaper,
  Settings2,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavKey =
  | "home"
  | "calendar"
  | "profile"
  | "blog"
  | "news"
  | "page"
  | "publications"
  | "system"
  | "members";

export type NavItem = {
  key: NavKey;
  label: string;
  /** Short label for the mobile tab bar. */
  short: string;
  icon: LucideIcon;
  href: string;
  badge?: "pending" | "drafts";
};

export type NavGroup = { label: string; adminOnly: boolean; items: NavItem[] };

export const navGroups: NavGroup[] = [
  {
    label: "個人",
    adminOnly: false,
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
    ],
  },
  {
    label: "網站出版",
    adminOnly: true,
    items: [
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
      },
      {
        key: "page",
        label: "自訂頁面",
        short: "頁面",
        icon: FileText,
        href: "/workspace/content?kind=page",
      },
      {
        key: "publications",
        label: "研究與成果",
        short: "成果",
        icon: FlaskConical,
        href: "/workspace/publications",
      },
    ],
  },
  {
    label: "系統",
    adminOnly: true,
    items: [
      {
        key: "system",
        label: "系統總覽",
        short: "系統",
        icon: Settings2,
        href: "/workspace/system",
      },
      {
        key: "members",
        label: "成員與帳號",
        short: "成員",
        icon: Users,
        href: "/workspace/members",
      },
    ],
  },
];

/** Resolve the active nav entry from the current location. */
export function activeNavKey(pathname: string, search: string): NavKey {
  const path = pathname.replace(/\/$/, "");
  if (path === "/workspace/content") {
    const kind = new URLSearchParams(search).get("kind");
    return kind === "news" || kind === "page" ? kind : "blog";
  }
  const segment = path.split("/")[2];
  const keys: NavKey[] = ["calendar", "profile", "publications", "system", "members"];
  return keys.find((key) => key === segment) ?? "home";
}

export function visibleGroups(canManage: boolean) {
  return navGroups.filter((group) => canManage || !group.adminOnly);
}
