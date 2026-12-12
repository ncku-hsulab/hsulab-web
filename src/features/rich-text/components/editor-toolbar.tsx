import { useRef, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToolbarItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Opens a menu anchored to this button. */
  menu?: ReactNode;
  onSelect?: () => void;
  active?: boolean;
  disabled?: boolean;
  /** Show the text label on wide screens. */
  showLabel?: boolean;
  /** Divider before this item. */
  divider?: boolean;
  /** Hide on small screens (the action is reachable elsewhere). */
  desktopOnly?: boolean;
  /** Show only on small screens. */
  mobileOnly?: boolean;
};

const keepFocus = (event: React.MouseEvent) => event.preventDefault();

/**
 * Static formatting bar pinned to the bottom of the editor. Menus are anchored popovers
 * that never take focus from the text, so ↑↓/Enter/Esc keep working while typing.
 */
export function EditorToolbar({
  items,
  openMenu,
  onOpenMenu,
  label,
}: {
  items: ToolbarItem[];
  openMenu: string | null;
  onOpenMenu: (id: string | null) => void;
  label: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={label}
      className="pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar overflow-y-hidden rounded-[16px] bg-popover/95 p-1 shadow-float backdrop-blur"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const open = openMenu === item.id;
        const button = (
          <button
            type="button"
            title={item.label}
            aria-expanded={item.menu ? open : undefined}
            aria-haspopup={item.menu ? "dialog" : undefined}
            disabled={item.disabled}
            aria-pressed={item.menu ? undefined : item.active}
            onMouseDown={keepFocus}
            onClick={
              item.menu
                ? () => onOpenMenu(open ? null : item.id)
                : () => {
                    onOpenMenu(null);
                    item.onSelect?.();
                  }
            }
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] transition-colors disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center",
              open
                ? "bg-muted text-foreground"
                : item.active
                  ? "bg-accent text-accent-foreground"
                  : "text-foreground/70 hover:bg-muted hover:text-foreground",
              item.desktopOnly && "max-sm:hidden",
              item.mobileOnly && "sm:hidden",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {item.showLabel ? (
              <span className="max-sm:sr-only">{item.label}</span>
            ) : (
              <span className="sr-only">{item.label}</span>
            )}
            {item.menu && item.showLabel && (
              <ChevronDown className="size-3 opacity-50 max-sm:hidden" aria-hidden />
            )}
          </button>
        );
        return (
          <span
            key={item.id}
            className={cn(
              "flex items-center",
              item.desktopOnly && "max-sm:hidden",
              item.mobileOnly && "sm:hidden",
            )}
          >
            {item.divider && <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />}
            {item.menu ? (
              <PopoverPrimitive.Root
                open={open}
                onOpenChange={(next) => onOpenMenu(next ? item.id : null)}
              >
                <PopoverPrimitive.Anchor asChild>{button}</PopoverPrimitive.Anchor>
                <PopoverPrimitive.Portal>
                  <PopoverPrimitive.Content
                    side="top"
                    align="start"
                    sideOffset={10}
                    collisionPadding={{ top: 76, bottom: 12, left: 12, right: 12 }}
                    onOpenAutoFocus={(event) => event.preventDefault()}
                    onCloseAutoFocus={(event) => event.preventDefault()}
                    onInteractOutside={(event) => {
                      if (bar.current?.contains(event.target as Node)) event.preventDefault();
                    }}
                    className="z-50 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-[14px] border border-border bg-popover shadow-float outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[side=top]:slide-in-from-bottom-2"
                  >
                    {item.menu}
                  </PopoverPrimitive.Content>
                </PopoverPrimitive.Portal>
              </PopoverPrimitive.Root>
            ) : (
              button
            )}
          </span>
        );
      })}
    </div>
  );
}
