import { Check, type LucideIcon } from "lucide-react";
import { m } from "motion/react";
import { useEffect, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

export type BlockAction = {
  label: string;
  hint: string;
  search: string;
  icon: LucideIcon;
  active?: boolean;
  run: () => void;
};

export function MenuRow({
  icon: Icon,
  label,
  onClick,
  destructive,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-muted",
        destructive && "text-destructive hover:bg-destructive/10",
      )}
    >
      <Icon className="size-4" />
      {label}
    </button>
  );
}

export function InsertMenu({
  menuId,
  ariaLabel,
  title,
  actions,
  activeIndex,
  onHover,
  reduced,
  onRun,
  onCancel,
  className,
  style,
  empty,
  embedded,
}: {
  menuId: string;
  ariaLabel: string;
  title: string;
  actions: BlockAction[];
  activeIndex: number;
  onHover: (index: number) => void;
  reduced: boolean;
  onRun: (index: number) => void;
  onCancel: () => void;
  className?: string;
  style?: CSSProperties;
  empty?: boolean;
  /** Rendered inside the editor dock's morphing panel instead of floating at the caret. */
  embedded?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = list.current;
    const row = container?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!container || !row) return;
    const box = container.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < box.top) container.scrollTop += item.top - box.top;
    else if (item.bottom > box.bottom) container.scrollTop += item.bottom - box.bottom;
  }, [activeIndex]);
  return (
    <m.div
      ref={list}
      role="menu"
      tabIndex={-1}
      aria-label={ariaLabel}
      data-insert-menu={menuId}
      initial={reduced || embedded ? false : { opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      style={style}
      className={cn(
        "overflow-y-auto overscroll-contain p-1.5 text-popover-foreground",
        embedded
          ? "max-h-[min(20rem,50dvh,var(--radix-popover-content-available-height))] w-full bg-transparent"
          : "z-50 max-h-80 w-72 rounded-xl border border-border bg-popover shadow-float",
        className,
      )}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <p className="px-2 pt-1 pb-1.5 font-mono text-[10.5px] font-medium tracking-wider text-muted-foreground uppercase">
        {empty ? "沒有符合的區塊" : title}
      </p>
      {actions.map((action, index) => {
        const Icon = action.icon;
        return (
          <button
            key={action.label}
            type="button"
            role={action.active === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={action.active === undefined ? undefined : action.active}
            data-index={index}
            data-active={index === activeIndex ? "" : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onHover(index)}
            onClick={() => onRun(index)}
            className="group flex w-full items-center gap-3 rounded-[12px] px-2 py-1.5 text-left outline-none data-[active]:bg-muted"
          >
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-[10px] border border-border",
                action.active
                  ? "bg-accent text-accent-foreground"
                  : "bg-card text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">{action.label}</span>
              {action.hint && !embedded && (
                <span className="block truncate text-xs text-muted-foreground">{action.hint}</span>
              )}
            </span>
            {embedded && action.hint && (
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {action.hint}
              </span>
            )}
            {action.active && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
          </button>
        );
      })}
      <button
        type="button"
        role="menuitem"
        data-cancel=""
        onMouseDown={(event) => event.preventDefault()}
        onClick={onCancel}
        className={cn(
          "mt-1 w-full rounded-[12px] px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted",
          embedded && "sr-only",
        )}
      >
        取消
      </button>
    </m.div>
  );
}
