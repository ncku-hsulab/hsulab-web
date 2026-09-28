import { Ellipsis } from "lucide-react";
import { navGroups, type NavKey } from "@/features/workspace/lib/nav";

export function MobileTabBar({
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
