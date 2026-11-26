/**
 * List navigation shared by the workspace lists, following the public blog: one row of tabs
 * that pages sideways, and on phones a bottom capsule that morphs into the search panel
 * (adapted from Great UI FloatingMenu, see src/posts/floating-filter.tsx for the license).
 */
import { Plus, Search, X } from "lucide-react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useIsPresent,
  useReducedMotion,
} from "motion/react";
import { Dialog, Portal } from "radix-ui";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useVisualViewport } from "@/hooks/use-visual-viewport";
import { cn } from "@/lib/utils";

const morph = { type: "spring" as const, stiffness: 320, damping: 34, mass: 0.9 };

export function FilterTabs<T extends string>({
  label,
  value,
  options,
  onChange,
  onSearch,
  filtered,
  trailing,
  className,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Phones: opens the search panel. */
  onSearch?: () => void;
  filtered?: boolean;
  trailing?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  const list = useRef<HTMLFieldSetElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const update = () =>
      setEdges({
        start: element.scrollLeft > 4,
        end: element.scrollLeft + element.clientWidth < element.scrollWidth - 4,
      });
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [options.length]);

  const fade = 28;
  const mask = `linear-gradient(to right, ${edges.start ? "transparent" : "#000"} 0, #000 ${fade}px, #000 calc(100% - ${fade}px), ${edges.end ? "transparent" : "#000"} 100%)`;

  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <fieldset
        ref={list}
        className="no-scrollbar m-0 flex border-0 p-0 min-w-0 flex-1 snap-x snap-proximity gap-1 overflow-x-auto overflow-y-hidden scroll-px-2"
        style={{ maskImage: mask, WebkitMaskImage: mask }}
      >
        <legend className="sr-only">{label}</legend>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={checked}
              onClick={(event) => {
                onChange(option.value);
                event.currentTarget.scrollIntoView({
                  inline: "nearest",
                  block: "nearest",
                  behavior: reduced ? "auto" : "smooth",
                });
              }}
              className={cn(
                "relative h-9 shrink-0 snap-start rounded-full px-4 text-sm whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:h-10",
                checked
                  ? "font-medium text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {checked && (
                <motion.span
                  layoutId={`filter-tab-${id}`}
                  className="absolute inset-0 rounded-full bg-primary"
                  transition={
                    reduced ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 38 }
                  }
                />
              )}
              <span className="relative">{option.label}</span>
            </button>
          );
        })}
      </fieldset>
      {trailing}
      {onSearch && (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={filtered ? "搜尋與篩選（已套用）" : "搜尋與篩選"}
          onClick={onSearch}
          className="relative grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground shadow-soft transition-transform active:scale-95 lg:hidden"
        >
          <Search className="size-[18px]" aria-hidden />
          {filtered && (
            <span className="absolute top-2 right-2 size-2 rounded-full bg-primary ring-2 ring-card" />
          )}
        </button>
      )}
    </div>
  );
}

/**
 * Phones only: a capsule with search and create above the tab bar. Search morphs into a
 * panel with the query field and any extra filters; submitting closes it.
 */
export function FilterDock({
  open,
  onOpenChange,
  title,
  summary,
  query,
  onQueryChange,
  onSubmit,
  placeholder,
  searchLabel,
  filtered,
  onClear,
  create,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  summary?: ReactNode;
  query: string;
  onQueryChange: (query: string) => void;
  onSubmit: () => void;
  placeholder: string;
  searchLabel: string;
  filtered: boolean;
  onClear?: () => void;
  create?: { label: string; onClick: () => void; disabled?: boolean };
  children?: ReactNode;
}) {
  const surface = useId();
  const present = useIsPresent();
  // The phone keyboard shrinks the visible area; the panel rides above it.
  const viewport = useVisualViewport(open);
  const inputId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
    onOpenChange(false);
  };
  return (
    <MotionConfig reducedMotion="user" transition={morph}>
      <Portal.Root asChild>
        <div
          inert={!present}
          aria-hidden={!present || undefined}
          data-floating-dock={present ? "" : undefined}
          className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 flex justify-center gap-2 px-4 lg:hidden"
        >
          {!open && (
            <motion.button
              type="button"
              layoutId={surface}
              layoutCrossfade={false}
              aria-haspopup="dialog"
              onClick={() => onOpenChange(true)}
              // The real radius (half the 48px height) so the morph keeps its corners.
              style={{ borderRadius: 24 }}
              className="pointer-events-auto flex h-12 items-center bg-foreground px-5 text-sm font-medium text-background shadow-float"
            >
              <motion.span layout="position" className="flex items-center gap-2">
                <Search className="size-4" aria-hidden />
                {/* Once applied, say what is filtered instead of repeating "搜尋". */}
                {query && filtered ? (
                  <span className="max-w-[9rem] truncate">「{query}」</span>
                ) : filtered ? (
                  <span>已篩選</span>
                ) : (
                  <span>搜尋</span>
                )}
              </motion.span>
            </motion.button>
          )}
          {create && !open && (
            <motion.button
              type="button"
              aria-label={create.label}
              title={create.label}
              data-tour="list-create"
              disabled={create.disabled}
              onClick={create.onClick}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="pointer-events-auto grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-float active:scale-95 disabled:opacity-50"
            >
              <Plus className="size-5" aria-hidden />
            </motion.button>
          )}
        </div>
      </Portal.Root>
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <AnimatePresence>
          {open && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="fixed inset-0 z-40 bg-foreground/15 backdrop-blur-[2px] lg:hidden"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                />
              </Dialog.Overlay>
              <Dialog.Content
                asChild
                forceMount
                aria-describedby={undefined}
                onOpenAutoFocus={(event) => {
                  // Opening search means typing.
                  event.preventDefault();
                  document.getElementById(inputId)?.focus();
                }}
              >
                <motion.div
                  layoutId={surface}
                  layoutCrossfade={false}
                  style={{
                    ...viewport,
                    borderRadius: 28,
                    bottom:
                      "max(calc(5.25rem + env(safe-area-inset-bottom)), calc(var(--dialog-viewport-bottom, 0px) + 12px))",
                  }}
                  className="fixed inset-x-3 z-50 mx-auto max-w-md overflow-hidden border border-border bg-card shadow-float lg:hidden"
                >
                  <motion.div
                    className="grid gap-4 p-4"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1, transition: { delay: 0.08, duration: 0.2 } }}
                    exit={{ opacity: 0, transition: { duration: 0.06 } }}
                  >
                    <div className="flex items-center gap-2">
                      <Dialog.Title className="text-[15px] font-semibold">{title}</Dialog.Title>
                      {summary && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {summary}
                        </span>
                      )}
                      <Dialog.Close
                        aria-label="關閉"
                        className="ml-auto grid size-9 place-items-center rounded-full bg-muted/80 text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-4" aria-hidden />
                      </Dialog.Close>
                    </div>
                    <search>
                      <form className="flex gap-2" onSubmit={submit}>
                        <label htmlFor={inputId} className="sr-only">
                          {searchLabel}
                        </label>
                        <div className="relative min-w-0 flex-1">
                          <Search
                            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                          />
                          <input
                            id={inputId}
                            type="search"
                            value={query}
                            onChange={(event) => onQueryChange(event.target.value)}
                            placeholder={placeholder}
                            maxLength={100}
                            enterKeyHint="search"
                            className="h-11 w-full rounded-full border border-border bg-background pr-4 pl-10 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
                          />
                        </div>
                        <button
                          type="submit"
                          className="h-11 shrink-0 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground"
                        >
                          搜尋
                        </button>
                      </form>
                    </search>
                    {children}
                    {filtered && onClear && (
                      <button
                        type="button"
                        onClick={() => {
                          onClear();
                          onOpenChange(false);
                        }}
                        className="justify-self-start text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        清除搜尋與篩選
                      </button>
                    )}
                  </motion.div>
                </motion.div>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>
    </MotionConfig>
  );
}

/** Staggered, reduced-motion aware entry for list cards. */
export function CardItem({ index, children }: { index: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.li
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.035, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="min-w-0"
    >
      {children}
    </motion.li>
  );
}

export const cardClass =
  "group relative flex h-full w-full flex-col gap-2.5 rounded-2xl border border-border bg-card p-4 text-left shadow-soft transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-float focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.99] disabled:cursor-wait sm:p-5";
