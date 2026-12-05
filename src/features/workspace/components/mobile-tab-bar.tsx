import { Link } from "@tanstack/react-router";
import { Check, Ellipsis } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  phoneNav,
  sectionOf,
  workspaceLinkProps,
  type NavItem,
  type NavKey,
} from "@/features/workspace/lib/nav";

const tabClass =
  "relative flex h-16 w-full flex-col items-center justify-center gap-1 rounded-2xl text-[11px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[current=true]:font-semibold data-[current=true]:text-primary";

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -top-1 -right-2 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-semibold text-primary-foreground">
      {count}
    </span>
  );
}

/**
 * Phones: four main tabs and 「更多」, a bottom sheet with the other first-level pages.
 * Second-level pages are reached from their parent page.
 */
export function MobileTabBar({
  hidden,
  active,
  level,
  pending,
  drafts,
}: {
  hidden: boolean;
  active: NavKey;
  level: WebsiteLevel | null;
  pending: number;
  drafts: number;
}) {
  const [open, setOpen] = useState(false);
  const { tabs, more } = phoneNav(level);
  const section = sectionOf(active);
  const badgeFor = (item: NavItem) =>
    item.badge === "pending" ? pending : item.badge === "drafts" ? drafts : 0;
  const inMore = more.flatMap((group) => group.items);
  const moreCurrent = inMore.find((item) => item.key === section);
  const moreBadge = inMore.reduce((sum, item) => sum + badgeFor(item), 0);
  return (
    <nav
      aria-label="快速導覽"
      hidden={hidden}
      className="workspace-tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {tabs.map((item) => {
          const Icon = item.icon;
          const current = item.key === section;
          return (
            <li key={item.key} className="flex-1">
              <Link
                {...workspaceLinkProps(item.href)}
                // The section decides the current tab; the router's own fuzzy match would
                // also mark 總覽 (/workspace) on every page beneath it.
                activeOptions={{ exact: true, includeSearch: false }}
                aria-current={current ? "page" : undefined}
                data-current={current}
                data-tour={`nav-${item.key}`}
                className={tabClass}
              >
                <span className="relative">
                  <Icon className="size-5" />
                  <Badge count={badgeFor(item)} />
                </span>
                {item.short}
              </Link>
            </li>
          );
        })}
        {more.length > 0 && (
          <li className="flex-1">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                data-current={Boolean(moreCurrent)}
                data-tour="nav-more"
                aria-label={moreCurrent ? `更多，目前在「${moreCurrent.label}」` : "更多"}
                className={tabClass}
              >
                <span className="relative">
                  <Ellipsis className="size-5" aria-hidden />
                  <Badge count={moreBadge} />
                </span>
                更多
              </SheetTrigger>
              <SheetContent
                side="bottom"
                showCloseButton={false}
                className="gap-0 [--sheet-max:85dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-0 bg-background px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none"
              >
                <span
                  aria-hidden
                  className="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-border"
                />
                <SheetTitle className="px-2 pt-1 pb-1 text-[15px]">更多</SheetTitle>
                <SheetDescription className="sr-only">其他管理頁面</SheetDescription>
                <div className="grid gap-4 pt-2">
                  {more.map((group) => (
                    <MoreGroup key={group.label} label={group.label}>
                      {group.items.map((item) => (
                        <MoreRow
                          key={item.key}
                          item={item}
                          current={item.key === section}
                          badge={badgeFor(item)}
                          onPick={() => setOpen(false)}
                        />
                      ))}
                    </MoreGroup>
                  ))}
                </div>
              </SheetContent>
            </Sheet>
          </li>
        )}
      </ul>
    </nav>
  );
}

function MoreGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="grid gap-1">
      <h3 className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground">
        {label}
      </h3>
      <ul className="grid gap-0.5">{children}</ul>
    </section>
  );
}

function MoreRow({
  item,
  current,
  badge,
  onPick,
}: {
  item: NavItem;
  current: boolean;
  badge: number;
  onPick: () => void;
}) {
  const Icon = item.icon;
  return (
    <li>
      <Link
        {...workspaceLinkProps(item.href)}
        activeOptions={{ exact: true, includeSearch: false }}
        aria-current={current ? "page" : undefined}
        data-tour={`nav-${item.key}`}
        onClick={onPick}
        className={cn(
          "flex min-h-14 items-center gap-3 rounded-2xl px-2 py-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          current ? "bg-accent" : "hover:bg-muted/70 active:bg-muted",
        )}
      >
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-5",
            current ? "bg-primary text-primary-foreground" : "bg-muted/70 text-foreground",
          )}
        >
          <Icon aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium">{item.label}</span>
          {item.description && (
            <span className="block truncate text-[12.5px] text-muted-foreground">
              {item.description}
            </span>
          )}
        </span>
        {badge > 0 && (
          <span className="rounded-full bg-primary px-1.5 py-px text-[11px] font-semibold text-primary-foreground tabular-nums">
            {badge}
          </span>
        )}
        {current && <Check className="size-4 shrink-0 text-primary" aria-label="目前頁面" />}
      </Link>
    </li>
  );
}
