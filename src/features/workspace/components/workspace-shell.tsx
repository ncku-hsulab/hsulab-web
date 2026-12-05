import { Link, useLocation, useRouter, useRouterState } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { lockZoomWhenInstalled } from "@/features/workspace/lib/app-zoom-lock";
import { watchForNewRelease, workspaceMessageUrl } from "@/features/workspace/lib/app-update";
import { cn } from "@/lib/utils";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import {
  activeNavKey,
  navItem,
  parentOf,
  sectionOf,
  visibleGroups,
  type NavItem,
} from "@/features/workspace/lib/nav";
import { MobileTabBar } from "./mobile-tab-bar";
import { BrandMark, SidebarLink, SiteCard, CollapseButton, AccountMenu } from "./sidebar";
import { RouteView } from "./route-view";
import { DeviceSetupProvider } from "@/features/device-setup/components/device-setup-provider";
import { TourButton, TourCenter, TourOffer } from "@/features/tour/components/tour-center";
import { topicsForLevel, useWorkspaceTour } from "@/features/tour/hooks/use-workspace-tour";
import { TourLauncherContext, type TourLauncher } from "@/features/tour/hooks/tour-launcher";
import { routeViewKey } from "@/features/workspace/lib/route-static-data";

export type ShellUser = {
  displayName: string;
  level: WebsiteLevel;
  pending: number;
  drafts: number;
  /** Offer the guided tour on this visit. */
  tourDue: boolean;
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

/** A page whose title is data (a 說明 topic) names itself in the phone's top bar. */
const BarTitleContext = createContext<(title: string | null) => void>(() => {});
export function useBarTitle(title: string | null) {
  const setTitle = useContext(BarTitleContext);
  useEffect(() => {
    setTitle(title);
    return () => setTitle(null);
  }, [title, setTitle]);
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
  const [focused, setFocused] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [barTitle, setBarTitle] = useState<string | null>(null);
  // The workspace service worker makes the app installable and carries push notifications.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/workspace-sw.js", { scope: "/workspace" })
      .catch(() => undefined);
  }, []);
  useEffect(() => lockZoomWhenInstalled(), []);
  const router = useRouter();
  // A notification click (workspace-sw.js) takes this window to its page.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent<unknown>) => {
      const url = workspaceMessageUrl(event.data);
      if (url) void router.navigate({ href: url });
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);
  useEffect(() => watchForNewRelease(router), [router]);
  const reduced = useReducedMotion();
  const tour = useWorkspaceTour({ level: user?.level ?? null, due: Boolean(user?.tourDue) });
  const launcher: TourLauncher = {
    available: (id) => topicsForLevel(user?.level ?? null).some((topic) => topic.id === id),
    label: (id) =>
      topicsForLevel(user?.level ?? null).find((topic) => topic.id === id)?.label ?? id,
    start: (id) => tour.start([id]),
  };
  const pageKey = useRouterState({ select: (state) => routeViewKey(state.matches.at(-1)) });
  const pagePath = useRouterState({
    select: (state) => state.matches.at(-1)?.pathname ?? state.location.pathname,
  });
  const pageDepth = parentOf[activeNavKey(pagePath, "")] ? 1 : 0;
  const navigating = useRouterState({ select: (state) => state.isLoading });
  const groups = visibleGroups(user?.level ?? null);
  const activeItem = navItem(active);
  const parent = parentOf[active] ? navItem(parentOf[active]) : null;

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
      <BarTitleContext.Provider value={setBarTitle}>
        <TourLauncherContext.Provider value={launcher}>
          <DeviceSetupProvider enabled={Boolean(user)} onScreenChange={setSetupOpen}>
            <div
              className={cn(
                "min-h-dvh lg:grid lg:transition-[grid-template-columns] lg:duration-300 lg:ease-(--ease-out)",
                collapsed
                  ? "lg:grid-cols-[68px_minmax(0,1fr)]"
                  : "lg:grid-cols-[252px_minmax(0,1fr)]",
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
                  className={cn(
                    "flex h-16 items-center gap-2 px-4",
                    collapsed && "justify-center px-0",
                  )}
                >
                  <Link
                    to="/workspace"
                    className="group flex min-w-0 items-center gap-2.5 rounded-md outline-offset-4"
                    aria-label="HsuLab 網站管理，回到總覽"
                  >
                    <BrandMark />
                    {!collapsed && (
                      <span className="min-w-0 leading-none">
                        <span className="block text-[15px] font-bold tracking-[0.08em]">
                          HSULAB
                        </span>
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          網站管理
                        </span>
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
                              active={item.key === sectionOf(active)}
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
                    {user && <TourButton onOpen={tour.openCenter} />}
                    {collapsed && (
                      <CollapseButton collapsed={collapsed} onToggle={toggleCollapsed} />
                    )}
                  </div>
                </div>
              </aside>

              {/* Mobile top bar */}
              <header
                className={cn(
                  "workspace-top-bar sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-3 border-b border-border bg-background/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden",
                  focused && "hidden",
                )}
              >
                {/* First-level pages show the brand; second-level pages the way back to their parent. */}
                <AnimatePresence mode="popLayout" initial={false}>
                  {parent ? (
                    <motion.div
                      key={`back-${parent.key}`}
                      initial={reduced ? false : { opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 12 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="flex min-w-0 flex-1 items-center"
                    >
                      <Link
                        to={parent.href}
                        className="-ml-2 flex h-10 items-center gap-0.5 rounded-full pr-2 pl-1 text-[15px] text-muted-foreground hover:bg-accent"
                      >
                        <ChevronLeft className="size-5" aria-hidden />
                        {parent.label}
                      </Link>
                      <span className="mx-1.5 text-border" aria-hidden>
                        /
                      </span>
                      <p className="min-w-0 truncate text-[15px] font-semibold">
                        {barTitle ?? activeItem.label}
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="brand"
                      initial={reduced ? false : { opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <Link to="/workspace" aria-label="回到總覽" className="rounded-md">
                        <BrandMark />
                      </Link>
                      <p className="min-w-0 truncate text-[15px] font-semibold">
                        {barTitle ?? activeItem.label}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
                {user && <TourButton onOpen={tour.openCenter} className="hover:bg-muted" />}
                <AccountMenu user={user} collapsed side="bottom" />
              </header>

              <div className="flex min-w-0 flex-col">
                <main
                  id="main-content"
                  tabIndex={-1}
                  aria-busy={navigating}
                  className={cn(
                    "min-w-0 flex-1 outline-none lg:pb-0",
                    // Editor docks float above the mobile tab bar unless the editor hides it.
                    focused
                      ? "[--editor-dock-offset:max(0.75rem,env(safe-area-inset-bottom))]"
                      : "pb-[calc(4.5rem+env(safe-area-inset-bottom))] [--editor-dock-offset:calc(5rem+env(safe-area-inset-bottom))] lg:[--editor-dock-offset:1rem]",
                  )}
                >
                  {/* Route snapshots retain outgoing pixels without another live Outlet.
                Viewport docks remain in body portals, outside the page transition. */}
                  <AnimatePresence>
                    {navigating && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{
                          opacity: 0,
                          transition: { duration: reduced ? 0 : 0.12, delay: 0 },
                        }}
                        transition={{ duration: reduced ? 0 : 0.12, delay: reduced ? 0 : 0.15 }}
                        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-accent"
                      >
                        <progress aria-label="正在載入頁面" className="sr-only" />
                        <div
                          aria-hidden
                          className="h-full w-1/3 bg-primary motion-safe:animate-[calendar-progress_1s_ease-in-out_infinite]"
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <RouteView viewKey={pageKey ?? pagePath} depth={pageDepth}>
                    {children}
                  </RouteView>
                </main>
              </div>

              {/* 設定這台裝置 comes first after signing in; the tour offer waits until it closes. */}
              <AnimatePresence>
                {tour.offer && !focused && !setupOpen && (
                  <TourOffer
                    key="tour-offer"
                    level={user?.level ?? null}
                    onStart={() => tour.start()}
                    onPick={tour.openCenter}
                    onDismiss={tour.dismissOffer}
                  />
                )}
              </AnimatePresence>
              <TourCenter
                level={user?.level ?? null}
                open={tour.centerOpen}
                memory={tour.memory}
                onClose={tour.closeCenter}
                onStart={tour.start}
                onResume={tour.resume}
              />

              {/* Mobile bottom tab bar */}
              <MobileTabBar
                hidden={focused}
                active={active}
                level={user?.level ?? null}
                pending={user?.pending ?? 0}
                drafts={user?.drafts ?? 0}
              />
            </div>
          </DeviceSetupProvider>
        </TourLauncherContext.Provider>
      </BarTitleContext.Provider>
    </FocusContext.Provider>
  );
}
