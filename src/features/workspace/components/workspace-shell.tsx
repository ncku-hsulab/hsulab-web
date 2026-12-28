import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { AnalyticsPending } from "./route-pending";
import { Link, useLocation, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AppShell, topBarClass } from "@ncku-hsulab/ui/app-shell";
import type { Crumb } from "@ncku-hsulab/ui/breadcrumbs";
import { useFocusLayoutState } from "@ncku-hsulab/ui/focus-layout";
import { MotionFeatures } from "@ncku-hsulab/ui/lib/motion";
import { pageInfo, useNavBarState } from "@ncku-hsulab/ui/nav-bar-state";
import { appBack, previousIs } from "@ncku-hsulab/ui/navigation/history";
import { NavigateProvider, type NavigateOptions } from "@ncku-hsulab/ui/navigation/link";
import { installRouterNavigation } from "@ncku-hsulab/ui/navigation/router-driver";
import { PhoneNavBar } from "@ncku-hsulab/ui/phone-nav-bar";
import { setPrefetch } from "@ncku-hsulab/ui/prefetch";
import { MoreSheet, TabBar } from "@ncku-hsulab/ui/tab-bar";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { useKeyboardViewport } from "@ncku-hsulab/ui/hooks/use-keyboard-viewport";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import { GettingStartedProvider } from "@/features/getting-started/components/getting-started-provider";
import { TourProvider } from "@/features/tour/components/tour-provider";
import { lockZoomWhenInstalled } from "@/features/workspace/lib/app-zoom-lock";
import { watchForNewRelease, workspaceMessageUrl } from "@/features/workspace/lib/app-update";
import { routeViewKey } from "@/features/workspace/lib/route-static-data";
import { saveTabBarFn } from "@/features/workspace/server/tab-bar.functions";
import {
  activeNavKey,
  navItem,
  parentOf,
  sectionOf,
  visibleGroups,
  type NavItem,
} from "@/features/workspace/lib/nav";
import { phoneTabs, tabPriorityFor, toTabItem } from "@/features/workspace/lib/tab-bar";
import { AccountMenu, BrandLockup, NavBadge, SidebarNav } from "./sidebar";

/** An absolute address: another site, not a workspace page. */
const isExternal = (href: string) => /^https?:\/\//.test(href);

export type ShellUser = {
  /** The member's id: 開始使用 remembers this device per account. */
  id: string;
  displayName: string;
  level: WebsiteLevel;
  pending: number;
  drafts: number;
  /** The phone tab bar's four tabs (empty: the default), read with the page for first paint. */
  tabs: readonly string[];
};

/**
 * The member's tab bar choice. It arrives with the workspace's loader (SSR), so the bar is right
 * in the first frame; a change shows at once, is saved, and goes back if the save fails.
 */
function useTabChoice(fromServer: readonly string[]) {
  const [state, setState] = useState({ source: fromServer, tabs: fromServer });
  // A newer read (another device changed it): it wins.
  if (state.source !== fromServer) setState({ source: fromServer, tabs: fromServer });
  async function save(tabs: string[]) {
    const previous = state.tabs;
    setState((current) => ({ ...current, tabs }));
    const result = await saveTabBarFn({ data: { tabs } }).catch(() => null);
    if (result?.ok) setState((current) => ({ ...current, tabs: result.tabs }));
    else {
      setState((current) => ({ ...current, tabs: previous }));
      toast.error("無法儲存分頁列，請稍後再試。");
    }
  }
  return { tabs: state.tabs, save };
}

/**
 * The signed-in frame, the shared `AppShell` (DESIGN.md §7): the sidebar on wide screens; below
 * 1024 px the nav bar and the phone tab bar, with the content scrolling between them. Navigation
 * runs on TanStack Router through the shared module's router driver, so page transitions, the
 * back link and scroll memory behave as in Portal.
 */
export function WorkspaceShell({
  user,
  children,
}: {
  user: ShellUser | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const location = useLocation();
  const active = activeNavKey(location.pathname, location.searchStr);
  const section = sectionOf(active);
  const level = user?.level ?? null;
  // Editors (and ceremonies) take the whole phone screen: no top bar, no tab bar.
  const [focused, withFocus] = useFocusLayoutState();
  const bar = useNavBarState();
  const [moreOpen, setMoreOpen] = useState(false);
  const [editingTabs, setEditingTabs] = useState(false);
  const choice = useTabChoice(user?.tabs ?? []);
  const { tabs, available, others } = phoneTabs(choice.tabs, level);
  const groups = visibleGroups(level);
  // Every sheet and dialog rides on the software keyboard.
  useKeyboardViewport();

  installRouterNavigation(router);
  // Rows, tabs and AppLinks load a page ahead through the router (its loader cache dedupes).
  useEffect(() => {
    // `href` is read by the router at run time (buildLocation); its types only list `to`.
    type PreloadOptions = Parameters<typeof router.preloadRoute>[0];
    setPrefetch((url) => {
      // Another site (說明文件) has nothing to load ahead here.
      if (isExternal(url)) return;
      void router.preloadRoute({ href: url } as PreloadOptions).catch(() => undefined);
    });
    return () => setPrefetch(undefined);
  }, [router]);
  // The workspace service worker makes the app installable and carries push notifications.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/workspace-sw.js", { scope: "/workspace" })
      .catch(() => undefined);
  }, []);
  useEffect(() => lockZoomWhenInstalled(), []);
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

  const enteringAnalytics = useRouterState({
    select: (state) =>
      state.isLoading &&
      state.location.pathname === "/workspace/analytics" &&
      state.matches.at(-1)?.pathname !== "/workspace/analytics",
  });
  const showAnalyticsPending = useDelayedPending(enteringAnalytics, { minimum: 0 });
  const pageKey = useRouterState({ select: (state) => routeViewKey(state.matches.at(-1)) });
  const pagePath = useRouterState({
    select: (state) => state.matches.at(-1)?.pathname ?? state.location.pathname,
  });
  // The page's depth in the shell's stage: a first-level page 0, its sub-pages (a content kind,
  // a docs topic) 1. Read from the page on screen (the committed match, ?kind= included), which
  // is what `pageKey` names while the next page still loads.
  const pageNav = useRouterState({
    select: (state) => {
      const match = state.matches.at(-1);
      const kind = (match?.search as { kind?: unknown } | undefined)?.kind;
      return activeNavKey(
        match?.pathname ?? state.location.pathname,
        typeof kind === "string" ? `?kind=${kind}` : "",
      );
    },
  });
  const pageDepth = parentOf[pageNav] ? 1 : 0;
  const pageWidth = useRouterState({
    select: (state) => state.matches.at(-1)?.staticData?.pageWidth,
  });

  /** Any workspace href; toward a parent (‹) it pops back when that is the previous entry. */
  function navigate(href: string, options: NavigateOptions = {}) {
    // Another site (說明文件, from the tab bar or 更多): a new tab, the workspace stays.
    if (isExternal(href)) {
      window.open(href, "_blank", "noopener,noreferrer");
      return;
    }
    if (options.back && previousIs(href)) return appBack();
    void router.navigate({ href });
  }

  const badgeFor = (item: NavItem) =>
    item.badge === "pending"
      ? (user?.pending ?? 0)
      : item.badge === "drafts"
        ? (user?.drafts ?? 0)
        : 0;
  const badges = Object.fromEntries(available.map((item) => [item.key, badgeFor(item)]));
  // The page header's parent, else the navigation's.
  const parent = parentOf[active] ? navItem(parentOf[active]) : null;
  const back: Crumb | undefined =
    bar.back ?? (parent ? { label: parent.label, href: parent.href } : undefined);
  const account = { displayName: user?.displayName ?? "", level: level ?? "member" } as const;

  return (
    <MotionFeatures>
      <NavigateProvider navigate={navigate}>
        <TourProvider who={{ level }}>
          <GettingStartedProvider userId={user?.id ?? null} focusMode={focused}>
            {withFocus(
              <AppShell
                sidebarLabel="管理區導覽"
                // Calendars and readers use the screen; the rest keep the shared column.
                mainClassName={pageWidth === "wide" ? "max-w-[1440px]" : undefined}
                sidebar={
                  <>
                    <div className="flex h-16 items-center px-4">
                      <Link
                        to="/workspace"
                        className="rounded-md"
                        aria-label="HsuLab 網站管理，回到總覽"
                      >
                        <BrandLockup />
                      </Link>
                    </div>
                    <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4" aria-label="主要導覽">
                      <SidebarNav groups={groups} section={section} badgeFor={badgeFor} />
                    </nav>
                    <div className="border-t border-sidebar-border p-3">
                      <AccountMenu user={account} />
                    </div>
                  </>
                }
                topBar={
                  focused ? null : (
                    <PhoneNavBar
                      className={topBarClass}
                      back={back}
                      onBack={() => back && navigate(back.href, { back: true })}
                      title={bar.owned ? bar.title : navItem(active).label}
                      collapsed={bar.collapsed}
                      pinned={bar.owned ? bar.pinned : true}
                      info={pageInfo(bar)}
                      brand={
                        <Link to="/workspace" aria-label="回到總覽" className="rounded-md">
                          <BrandLockup compact />
                        </Link>
                      }
                      // The account menu is always here (the shared bar would show it only from
                      // tablets up). Its menu holds the secondary links, so no separate ⋯ is needed.
                      trailing={<AccountMenu user={account} compact />}
                    />
                  )
                }
                tabBar={
                  focused ? null : (
                    <>
                      <TabBar
                        tabs={tabs}
                        current={tabs.find((tab) => tab.id === section)?.id}
                        others={others.map((item) => item.key)}
                        onNavigate={navigate}
                        onMore={() => setMoreOpen(true)}
                        onEdit={() => {
                          setEditingTabs(true);
                          setMoreOpen(true);
                        }}
                        badges={badges}
                        anchor={(id) => `nav-${id}`}
                      />
                      <MoreSheet
                        open={moreOpen}
                        onOpenChange={setMoreOpen}
                        editing={editingTabs}
                        onEditingChange={setEditingTabs}
                        tabs={tabs}
                        priority={tabPriorityFor(level)}
                        available={available.map(toTabItem)}
                        groups={groups.map((group) => ({
                          title: group.label,
                          items: group.items.map(toTabItem),
                        }))}
                        onSave={(ids) => void choice.save(ids)}
                        onNavigate={(href) => {
                          setMoreOpen(false);
                          navigate(href);
                        }}
                        badges={badges}
                        badge={(count) => <NavBadge count={count} />}
                        anchor={(id) => `nav-${id}`}
                      />
                    </>
                  )
                }
              >
                <ViewTransition
                  viewKey={pageKey ?? pagePath}
                  depth={pageDepth}
                  width={pageWidth === "narrow" ? "narrow" : undefined}
                >
                  {enteringAnalytics && showAnalyticsPending ? <AnalyticsPending /> : children}
                </ViewTransition>
              </AppShell>,
            )}
          </GettingStartedProvider>
        </TourProvider>
      </NavigateProvider>
    </MotionFeatures>
  );
}
