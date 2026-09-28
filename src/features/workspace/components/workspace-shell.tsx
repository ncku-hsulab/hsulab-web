import { Link, useLocation } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { activeNavKey, navGroups, visibleGroups, type NavItem } from "@/features/workspace/lib/nav";
import { MobileTabBar } from "./mobile-tab-bar";
import { BrandMark, SidebarLink, SiteCard, CollapseButton, AccountMenu } from "./sidebar";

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
