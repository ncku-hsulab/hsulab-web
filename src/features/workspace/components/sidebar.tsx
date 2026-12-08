import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Compass, Globe2, LogOut, UserCog } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@ncku-hsulab/ui/dropdown-menu";
import { InitialAvatar } from "@ncku-hsulab/ui/initial-avatar";
import { cn } from "@ncku-hsulab/ui/lib/utils";
import { levelLabels, type WebsiteLevel } from "@/features/auth/lib/website-level";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { Logo } from "@/features/brand/components/logo";
import { useGettingStarted } from "@/features/getting-started/components/getting-started-provider";
import { menuLabel } from "@/features/getting-started/lib/plan";
import { attachPushEndpointOnSubmit } from "@/features/notifications/lib/push-client";
import { workspaceLinkProps, type NavGroup, type NavItem, type NavKey } from "../lib/nav";

/** The lab's mark, the same component as on the public site. */
export function BrandMark() {
  return <Logo className="shrink-0 [--logo-size:28px]" />;
}

/** The mark and the workspace's name (the sidebar; the phone bar's leading brand). */
export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <BrandMark />
      <span data-brand-text className={cn("min-w-0 leading-none", compact && "max-sm:sr-only")}>
        <span className="block text-[15px] font-bold tracking-[0.08em]">HSULAB</span>
        <span className="mt-1 block text-[11px] text-muted-foreground">網站管理</span>
      </span>
    </span>
  );
}

/** A count pill at an entry's end; nothing at zero. */
export function NavBadge({ count, active }: { count: number | undefined; active?: boolean }) {
  if (!count) return null;
  return (
    <span
      className={cn(
        "relative ml-auto grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1 text-[11px] leading-none font-semibold tabular-nums",
        active ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground",
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** The first-level pages, in the sidebar's groups (wide screens). */
export function SidebarNav({
  groups,
  section,
  badgeFor,
}: {
  groups: NavGroup[];
  /** The first-level page that holds the current one. */
  section: NavKey;
  badgeFor: (item: NavItem) => number;
}) {
  const reduced = useReducedMotion();
  return (
    <>
      {groups.map((group) => (
        <div key={group.label} className="mt-4 first:mt-1">
          <p className="mb-1 px-3 text-[11px] font-medium tracking-wider text-muted-foreground">
            {group.label}
          </p>
          <ul className="grid gap-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = item.key === section;
              if (item.external)
                return (
                  <li key={item.key}>
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-tour={`nav-${item.key}`}
                      className="flex h-9 items-center gap-3 rounded-full px-3 text-[13.5px] text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-foreground"
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 truncate">{item.label}</span>
                      <ArrowUpRight className="ml-auto size-3.5 shrink-0 opacity-60" aria-hidden />
                      <span className="sr-only">（新分頁）</span>
                    </a>
                  </li>
                );
              return (
                <li key={item.key}>
                  <Link
                    {...workspaceLinkProps(item.href)}
                    // The section decides; the router's fuzzy match would also mark 總覽.
                    activeOptions={{ exact: true, includeSearch: false }}
                    aria-current={active ? "page" : undefined}
                    data-tour={`nav-${item.key}`}
                    className={cn(
                      "relative flex h-9 items-center gap-3 rounded-full px-3 text-[13.5px] transition-colors",
                      active
                        ? "font-semibold text-primary-foreground"
                        : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-foreground",
                    )}
                  >
                    {active && (
                      <m.span
                        layoutId="sidebar-active"
                        className="absolute inset-0 rounded-full bg-primary"
                        transition={
                          reduced
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 520, damping: 40 }
                        }
                      />
                    )}
                    <Icon className="relative size-4 shrink-0" aria-hidden />
                    <span className="relative min-w-0 truncate">{item.label}</span>
                    <NavBadge count={badgeFor(item)} active={active} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

export type AccountUser = { displayName: string; level: WebsiteLevel } | null;

/**
 * The account menu: the sidebar's foot on wide screens, the top bar's avatar on tablets. Phones
 * reach the same things from 個人設定 (AccountSection).
 */
export function AccountMenu({ user, compact }: { user: AccountUser; compact?: boolean }) {
  const name = user?.displayName || "我的帳號";
  const level = levelLabels[user?.level ?? "member"];
  const gettingStarted = useGettingStarted();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`帳號選單：${name}`}
        className={cn(
          "flex items-center gap-2.5 rounded-xl text-left transition-colors hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent",
          compact ? "size-11 justify-center rounded-full" : "w-full p-2",
        )}
      >
        <InitialAvatar name={name} className={compact ? "size-8 text-xs" : "size-9"} />
        {!compact && (
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13px] font-medium">{name}</span>
            <span className="block truncate text-[11px] text-muted-foreground">{level}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={compact ? "bottom" : "top"}
        align="end"
        sideOffset={8}
        className="w-60"
      >
        <DropdownMenuLabel className="font-normal">
          <span className="block text-sm font-medium">{name}</span>
          <span className="block text-xs text-muted-foreground">{level}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/workspace/settings">
            <UserCog />
            個人設定
          </Link>
        </DropdownMenuItem>
        {gettingStarted?.setup.ready && (
          // After the menu has closed and handed focus back, so the screen keeps it.
          <DropdownMenuItem onSelect={() => window.setTimeout(gettingStarted.open, 0)}>
            <Compass />
            {menuLabel(gettingStarted.setup.progress.left)}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <a href="/zh" target="_blank" rel="noopener noreferrer">
            <Globe2 />
            查看公開網站
          </a>
        </DropdownMenuItem>
        {portalUrl && (
          <DropdownMenuItem asChild>
            <a href={portalUrl} target="_blank" rel="noopener noreferrer">
              <ArrowUpRight />
              單一入口
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <form action="/auth/logout" method="post" onSubmit={attachPushEndpointOnSubmit}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut />
              登出
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
