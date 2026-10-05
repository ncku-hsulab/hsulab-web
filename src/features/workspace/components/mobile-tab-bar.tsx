import { Link } from "@tanstack/react-router";
import {
  navGroups,
  sectionOf,
  workspaceLinkProps,
  type NavKey,
} from "@/features/workspace/lib/nav";

/** Phones: the first-level pages; second-level pages are reached from their parent page. */
export function MobileTabBar({
  hidden,
  active,
  canManage,
  pending,
  drafts,
}: {
  hidden: boolean;
  active: NavKey;
  canManage: boolean;
  pending: number;
  drafts: number;
}) {
  const tabs = navGroups
    .filter((group) => canManage || !group.adminOnly)
    .flatMap((group) => group.items);
  const section = sectionOf(active);
  return (
    <nav
      aria-label="快速導覽"
      hidden={hidden}
      className="workspace-tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {tabs.map((item) => {
          const Icon = item.icon;
          const count = item.badge === "pending" ? pending : item.badge === "drafts" ? drafts : 0;
          return (
            <li key={item.key} className="flex-1">
              <Link
                {...workspaceLinkProps(item.href)}
                aria-current={item.key === section ? "page" : undefined}
                className="relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary"
              >
                <span className="relative">
                  <Icon className="size-5" />
                  {count > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-semibold text-primary-foreground">
                      {count}
                    </span>
                  )}
                </span>
                {item.short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
