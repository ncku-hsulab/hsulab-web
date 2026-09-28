import { Link, useLocation } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Ellipsis,
  Globe2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { portalUrl } from "@/features/auth/portal-link";
import { cn } from "@/shared/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/shared/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { activeNavKey, navGroups, visibleGroups, type NavItem, type NavKey } from "./nav";

export type ShellUser = {
  displayName: string;
  canManage: boolean;
  pending: number;
  drafts: number;
};

const collapseKey = "hsulab.workspace.sidebar";

/** Editors request focus mode to hide the mobile top/bottom chrome while writing. */
const FocusContext = createContext<(focused: boolean) => void>(() => {});
export function useFocusMode(focused: boolean) {
  const setFocused = useContext(FocusContext);
  useEffect(() => {
    setFocused(focused);
    return () => setFocused(false);
  }, [focused, setFocused]);
}

export function WorkspaceShell({
  user,
  children,
}: {
  user: ShellUser | null;
  children: ReactNode;
}) {
  const location = useLocation();
  const active = activeNavKey(location.pathname, location.searchStr);
  const [collapsed, setCollapsed] = useState(false);
  // The "more" sheet belongs to the location it was opened on, so navigating closes it.
  const [moreOpenAt, setMoreOpenAt] = useState<string | null>(null);
  const moreOpen = moreOpenAt === location.href;
  const setMoreOpen = (open: boolean) => setMoreOpenAt(open ? location.href : null);
  const [focused, setFocused] = useState(false);
  const reduced = useReducedMotion();
  const groups = visibleGroups(Boolean(user?.canManage));
  const activeItem = navGroups.flatMap((group) => group.items).find((item) => item.key === active);

  useEffect(() => {
    try {
      // eslint-disable-next-line react/set-state-in-effect -- read persisted preference after hydration
      setCollapsed(localStorage.getItem(collapseKey) === "rail");
    } catch {
      /* Storage can be unavailable; keep the default expanded sidebar. */
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((value) => {
      try {
        localStorage.setItem(collapseKey, value ? "full" : "rail");
      } catch {
        /* Preference is optional. */
      }
      return !value;
    });
  }

  const badgeFor = (item: NavItem) =>
    item.badge === "pending"
      ? (user?.pending ?? 0)
      : item.badge === "drafts"
        ? (user?.drafts ?? 0)
        : 0;

  return (
    <FocusContext.Provider value={setFocused}>
      <div
        className={cn(
          "min-h-dvh lg:grid lg:transition-[grid-template-columns] lg:duration-300 lg:ease-(--ease-out)",
          collapsed ? "lg:grid-cols-[68px_minmax(0,1fr)]" : "lg:grid-cols-[252px_minmax(0,1fr)]",
        )}
      >
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          跳到主要內容
        </a>

        {/* Desktop sidebar */}
        <aside
          aria-label="管理區導覽"
          className="sticky top-0 hidden h-dvh flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex"
        >
          <div
            className={cn("flex h-16 items-center gap-2 px-4", collapsed && "justify-center px-0")}
          >
            <Link
              to="/workspace"
              className="group flex min-w-0 items-center gap-2.5 rounded-md outline-offset-4"
              aria-label="HsuLab 網站管理，回到總覽"
            >
              <BrandMark />
              {!collapsed && (
                <span className="min-w-0 leading-none">
                  <span className="block text-[15px] font-bold tracking-[0.08em]">HSULAB</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">網站管理</span>
                </span>
              )}
            </Link>
            {!collapsed && (
              <CollapseButton
                collapsed={collapsed}
                onToggle={toggleCollapsed}
                className="ml-auto"
              />
            )}
          </div>

          <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4" aria-label="主要導覽">
            {groups.map((group) => (
              <div key={group.label} className="mt-4 first:mt-1">
                {collapsed ? (
                  <div
                    className="mx-auto mb-2 h-px w-6 bg-sidebar-border first:hidden"
                    aria-hidden
                  />
                ) : (
                  <p className="mb-1 px-2.5 text-[11px] font-medium tracking-wider text-muted-foreground">
                    {group.label}
                  </p>
                )}
                <ul className="grid gap-0.5">
                  {group.items.map((item) => (
                    <li key={item.key}>
                      <SidebarLink
                        item={item}
                        active={item.key === active}
                        collapsed={collapsed}
                        badge={badgeFor(item)}
                        reduced={Boolean(reduced)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className="grid gap-2 p-3">
            <SiteCard collapsed={collapsed} />
            <div
              className={cn(
                "flex items-center gap-1 border-t border-sidebar-border pt-2",
                collapsed && "flex-col",
              )}
            >
              <div className="min-w-0 flex-1">
                <AccountMenu user={user} collapsed={collapsed} side="right" />
              </div>
              {collapsed && <CollapseButton collapsed={collapsed} onToggle={toggleCollapsed} />}
            </div>
          </div>
        </aside>

        {/* Mobile top bar */}
        <header
          className={cn(
            "sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md lg:hidden",
            focused && "hidden",
          )}
        >
          <Link to="/workspace" aria-label="回到總覽" className="rounded-md">
            <BrandMark />
          </Link>
          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">
            {activeItem?.label ?? "網站管理"}
          </p>
          <AccountMenu user={user} collapsed side="bottom" />
        </header>

        <div className="flex min-w-0 flex-col">
          <main
            id="main-content"
            tabIndex={-1}
            className={cn(
              "min-w-0 flex-1 outline-none lg:pb-0",
              // Editor docks float above the mobile tab bar unless the editor hides it.
              focused
                ? "[--editor-dock-offset:max(0.75rem,env(safe-area-inset-bottom))]"
                : "pb-[calc(4.5rem+env(safe-area-inset-bottom))] [--editor-dock-offset:calc(5rem+env(safe-area-inset-bottom))] lg:[--editor-dock-offset:1rem]",
            )}
          >
            <motion.div
              key={location.pathname}
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="min-h-full"
            >
              {children}
            </motion.div>
          </main>
        </div>

        {/* Mobile bottom tab bar */}
        <MobileTabBar
          hidden={focused}
          active={active}
          canManage={Boolean(user?.canManage)}
          pending={user?.pending ?? 0}
          onMore={() => setMoreOpen(true)}
          moreOpen={moreOpen}
        />
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetContent
            side="bottom"
            className="max-h-[85dvh] gap-0 rounded-t-2xl px-0 pb-[env(safe-area-inset-bottom)]"
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-border" aria-hidden />
            <SheetTitle className="px-5 pt-3 text-base">所有功能</SheetTitle>
            <SheetDescription className="sr-only">管理區所有頁面</SheetDescription>
            <nav className="overflow-y-auto px-3 pb-4" aria-label="所有功能">
              {groups.map((group) => (
                <div key={group.label} className="mt-4">
                  <p className="mb-1 px-2 text-xs font-medium text-muted-foreground">
                    {group.label}
                  </p>
                  <ul className="grid grid-cols-2 gap-1.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <li key={item.key}>
                          <a
                            href={item.href}
                            aria-current={item.key === active ? "page" : undefined}
                            className="flex min-h-12 items-center gap-2.5 rounded-lg border border-border bg-card px-3 text-sm font-medium aria-[current=page]:border-primary/30 aria-[current=page]:bg-accent"
                          >
                            <Icon className="size-4 text-muted-foreground" />
                            <span className="min-w-0 truncate">{item.label}</span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              <div className="mt-5 grid gap-1.5 px-1">
                <SiteCard collapsed={false} />
                {portalUrl && (
                  <a
                    href={portalUrl}
                    className="flex min-h-11 items-center justify-between text-sm"
                  >
                    單一入口 <ArrowUpRight className="size-4 text-muted-foreground" />
                  </a>
                )}
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </FocusContext.Provider>
  );
}

function BrandMark() {
  return (
    <span
      aria-hidden
      className="relative grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-[13px] font-bold text-primary-foreground"
    >
      H
      <span className="absolute right-1 bottom-1 size-1.5 rounded-full bg-marker" />
    </span>
  );
}

function SidebarLink({
  item,
  active,
  collapsed,
  badge,
  reduced,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  badge: number;
  reduced: boolean;
}) {
  const Icon = item.icon;
  const link = (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-9 items-center gap-3 rounded-md px-2.5 text-[13.5px] transition-colors",
        active
          ? "font-semibold text-foreground"
          : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-foreground",
        collapsed && "justify-center px-0",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active"
          transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }}
          className="absolute inset-0 rounded-md bg-card shadow-soft ring-1 ring-sidebar-border"
          aria-hidden
        />
      )}
      {active && (
        <span
          className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-primary"
          aria-hidden
        />
      )}
      <Icon className={cn("relative size-4 shrink-0", active ? "text-primary" : "opacity-70")} />
      {!collapsed && <span className="relative min-w-0 flex-1 truncate">{item.label}</span>}
      {badge > 0 &&
        (collapsed ? (
          <span className="absolute top-1.5 right-2.5 size-2 rounded-full bg-primary ring-2 ring-sidebar" />
        ) : (
          <span className="relative rounded-full bg-primary px-1.5 py-px text-[11px] font-semibold text-primary-foreground tabular-nums">
            {badge}
          </span>
        ))}
    </a>
  );
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">
        {item.label}
        {badge > 0 ? `（${badge}）` : ""}
      </TooltipContent>
    </Tooltip>
  );
}

/** The way back to the public site, shown as a small preview card of it. */
function SiteCard({ collapsed }: { collapsed: boolean }) {
  if (collapsed)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <a
            href="/zh"
            aria-label="查看公開網站"
            className="mx-auto grid size-9 place-items-center rounded-full bg-primary text-primary-foreground transition-transform hover:-translate-y-px"
          >
            <Globe2 className="size-4" />
          </a>
        </TooltipTrigger>
        <TooltipContent side="right">查看公開網站</TooltipContent>
      </Tooltip>
    );
  return (
    <a
      href="/zh"
      className="group relative flex items-center gap-3 overflow-hidden rounded-2xl bg-primary p-3 text-primary-foreground transition-transform hover:-translate-y-px active:scale-[0.99]"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.1] [background-image:linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] [background-size:14px_14px] [mask-image:linear-gradient(90deg,transparent_40%,#000)]"
      />
      <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-primary-foreground/12 ring-1 ring-primary-foreground/20">
        <Globe2 className="size-4" />
      </span>
      <span className="relative min-w-0 flex-1 leading-tight">
        <span className="block text-[13px] font-semibold">查看公開網站</span>
        <span className="flex items-center gap-1.5 text-[11px] text-primary-foreground/70">
          <span className="size-1.5 rounded-full bg-marker" aria-hidden />
          HsuLab 首頁
        </span>
      </span>
      <ArrowUpRight className="relative size-4 opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
    </a>
  );
}

function CollapseButton({
  collapsed,
  onToggle,
  className,
}: {
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            "grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
            className,
          )}
          aria-label={collapsed ? "展開側欄" : "收合側欄"}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{collapsed ? "展開側欄" : "收合側欄"}</TooltipContent>
    </Tooltip>
  );
}

function AccountMenu({
  user,
  collapsed,
  side,
}: {
  user: ShellUser | null;
  collapsed: boolean;
  side: "right" | "bottom";
}) {
  const name = user?.displayName || "我的帳號";
  const initial = name.slice(0, 1).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex w-full items-center gap-2.5 rounded-xl text-left transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent",
          collapsed ? "mx-auto size-9 justify-center" : "h-11 px-2",
          side === "bottom" && "size-10 hover:bg-muted",
        )}
        aria-label={`帳號選單：${name}`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground ring-1 ring-border">
          {initial}
        </span>
        {!collapsed && (
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13px] font-medium">{name}</span>
            <span className="block text-[11px] text-muted-foreground">
              {user?.canManage ? "網站管理員" : "實驗室成員"}
            </span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={side === "right" ? "right" : "bottom"}
        align="end"
        sideOffset={8}
        className="w-56"
      >
        <DropdownMenuLabel className="font-normal">
          <span className="block text-sm font-medium">{name}</span>
          <span className="block text-xs text-muted-foreground">
            {user?.canManage ? "網站管理員" : "實驗室成員"}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href="/workspace/profile">我的公開頁</a>
        </DropdownMenuItem>
        {portalUrl && (
          <DropdownMenuItem asChild>
            <a href={portalUrl}>
              單一入口
              <ArrowUpRight className="ml-auto size-4" />
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <form action="/auth/logout" method="post">
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut className="size-4" />
              登出
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileTabBar({
  hidden,
  active,
  canManage,
  pending,
  onMore,
  moreOpen,
}: {
  hidden: boolean;
  active: NavKey;
  canManage: boolean;
  pending: number;
  onMore: () => void;
  moreOpen: boolean;
}) {
  const all = navGroups.flatMap((group) => group.items);
  const primaryKeys: NavKey[] = canManage
    ? ["home", "calendar", "blog", "publications"]
    : ["home", "calendar", "profile"];
  const tabs = primaryKeys.map((key) => all.find((item) => item.key === key)!);
  const publishing: NavKey[] = ["blog", "news", "page"];
  const inMore = !tabs.some(
    (tab) => tab.key === active || (tab.key === "blog" && publishing.includes(active)),
  );
  return (
    <nav
      aria-label="快速導覽"
      hidden={hidden}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {tabs.map((item) => {
          const Icon = item.icon;
          const current =
            item.key === active || (item.key === "blog" && publishing.includes(active));
          return (
            <li key={item.key} className="flex-1">
              <a
                href={item.href}
                aria-current={current ? "page" : undefined}
                className="relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary"
              >
                <span className="relative">
                  <Icon className="size-5" />
                  {item.key === "calendar" && pending > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-semibold text-primary-foreground">
                      {pending}
                    </span>
                  )}
                </span>
                {item.key === "blog" ? "出版" : item.short}
              </a>
            </li>
          );
        })}
        <li className="flex-1">
          <button
            type="button"
            onClick={onMore}
            aria-expanded={moreOpen}
            aria-current={inMore ? "page" : undefined}
            className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary"
          >
            <Ellipsis className="size-5" />
            更多
          </button>
        </li>
      </ul>
    </nav>
  );
}
