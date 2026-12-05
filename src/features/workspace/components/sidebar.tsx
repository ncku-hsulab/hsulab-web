import type { ShellUser } from "./workspace-shell";
import { levelLabels } from "@/features/auth/lib/website-level";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Globe2, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion } from "motion/react";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { workspaceLinkProps, type NavItem } from "@/features/workspace/lib/nav";
import { Logo } from "@/features/brand/components/logo";
import { attachPushEndpointOnSubmit } from "@/features/notifications/lib/push-client";
import { useGettingStarted } from "@/features/getting-started/components/getting-started-provider";
import { menuLabel } from "@/features/getting-started/lib/plan";

/** The lab's mark, the same component as on the public site. */
export function BrandMark() {
  return <Logo className="shrink-0 [--logo-size:28px]" />;
}

export function SidebarLink({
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
    <Link
      {...workspaceLinkProps(item.href)}
      // `active` (the section) decides; the router's fuzzy match would also mark 總覽.
      activeOptions={{ exact: true, includeSearch: false }}
      aria-current={active ? "page" : undefined}
      data-tour={`nav-${item.key}`}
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
    </Link>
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
export function SiteCard({ collapsed }: { collapsed: boolean }) {
  if (collapsed)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <a
            href="/zh"
            target="_blank"
            rel="noopener noreferrer"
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
      target="_blank"
      rel="noopener noreferrer"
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

export function CollapseButton({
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

export function AccountMenu({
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
  const gettingStarted = useGettingStarted();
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
              {levelLabels[user?.level ?? "member"]}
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
            {levelLabels[user?.level ?? "member"]}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {gettingStarted?.setup.ready && (
          // After the menu has closed and handed focus back, so the screen keeps it.
          <DropdownMenuItem onSelect={() => window.setTimeout(gettingStarted.open, 0)}>
            {menuLabel(gettingStarted.setup.progress.left)}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/workspace/profile">我的公開頁</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="/zh" target="_blank" rel="noopener noreferrer">
            查看公開網站
            <Globe2 className="ml-auto size-4" />
          </a>
        </DropdownMenuItem>
        {portalUrl && (
          <DropdownMenuItem asChild>
            <a href={portalUrl} target="_blank" rel="noopener noreferrer">
              單一入口
              <ArrowUpRight className="ml-auto size-4" />
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <form action="/auth/logout" method="post" onSubmit={attachPushEndpointOnSubmit}>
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
