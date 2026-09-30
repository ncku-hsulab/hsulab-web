import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "motion/react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };

/** Root list plus one level of detail pages; the direction drives the slide. */
export function useSettingsStack<V extends string>(initial: V | null = null) {
  const [state, setState] = useState<{ view: V | null; direction: 1 | -1 }>({
    view: initial,
    direction: 1,
  });
  return {
    view: state.view,
    direction: state.direction,
    open: (view: V) => setState({ view, direction: 1 }),
    back: () => setState({ view: null, direction: -1 }),
  };
}

/** Follows its content's height with a spring, so switching pages resizes smoothly. */
function AutoHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <motion.div
      initial={false}
      animate={{ height }}
      transition={reduced ? { duration: 0 } : spring}
      // Clip the sliding pages sideways; the padding keeps focus rings visible.
      className="-mx-1 overflow-hidden px-1"
    >
      <div ref={inner} className="relative pb-1">
        {children}
      </div>
    </motion.div>
  );
}

/**
 * A settings panel with one header that turns into "back + page title" and pages that slide
 * sideways while the panel height follows. Used by the desktop side panel and the phone sheet.
 */
export function SettingsStack<V extends string>({
  title,
  titles,
  view,
  direction,
  onBack,
  onClose,
  root,
  detail,
  footer,
  className,
}: {
  title: string;
  titles: Record<V, string>;
  view: V | null;
  direction: 1 | -1;
  onBack: () => void;
  /** Shown in sheets; the desktop panel has its own toggle. */
  onClose?: () => void;
  root: ReactNode;
  detail: (view: V) => ReactNode;
  /** Only on the root page. */
  footer?: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const offset = reduced ? 0 : 40;
  const slide: Variants = {
    enter: (d: number) => ({ x: d * offset, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: -d * offset, opacity: 0 }),
  };
  const titleSlide: Variants = {
    enter: (d: number) => ({ x: d * (offset / 2), opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: -d * (offset / 2), opacity: 0 }),
  };
  const key = view ?? "root";
  return (
    <div className={className}>
      <div className="sticky top-0 z-10 flex h-14 items-center gap-1 bg-inherit">
        <AnimatePresence initial={false} mode="popLayout">
          {view && (
            <motion.button
              key="back"
              type="button"
              onClick={onBack}
              aria-label={`返回${title}`}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={spring}
              className="-ml-1.5 grid size-9 shrink-0 place-items-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </motion.button>
          )}
        </AnimatePresence>
        <motion.div
          layout="position"
          transition={spring}
          className="relative flex min-w-0 flex-1 items-center overflow-hidden"
        >
          <AnimatePresence initial={false} mode="popLayout" custom={direction}>
            <motion.h2
              key={key}
              custom={direction}
              variants={titleSlide}
              initial="enter"
              animate="center"
              exit="exit"
              transition={spring}
              className="truncate text-[15px] font-semibold"
            >
              {view ? titles[view] : title}
            </motion.h2>
          </AnimatePresence>
        </motion.div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full bg-muted/80 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <AutoHeight>
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <motion.div
            key={key}
            custom={direction}
            variants={slide}
            initial="enter"
            animate="center"
            exit="exit"
            transition={spring}
            className="w-full"
          >
            {view ? (
              detail(view)
            ) : (
              <>
                {root}
                {footer}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </AutoHeight>
    </div>
  );
}

export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-1.5">
      <h3 className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {children}
      </div>
    </section>
  );
}

export function SettingsRow({
  icon: Icon,
  label,
  value,
  onOpen,
  muted,
}: {
  icon: typeof ChevronRight;
  label: string;
  value?: ReactNode;
  onOpen: () => void;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left text-sm transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none active:bg-muted"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="shrink-0">{label}</span>
      <span
        className={cn(
          "ml-auto min-w-0 truncate text-right text-[13px]",
          muted ? "text-muted-foreground/70" : "text-muted-foreground",
        )}
      >
        {value}
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}

/** One radio list that reads like a settings page: tap an option, see the check. */
export function SettingsChoices<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card"
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            // A settings-style list row; native radios cannot carry this layout.
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
            role="radio"
            aria-checked={checked}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left text-sm transition-colors hover:bg-muted/70 disabled:opacity-60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate">{option.label}</span>
              {option.hint && (
                <span className="block truncate text-xs text-muted-foreground">{option.hint}</span>
              )}
            </span>
            <AnimatePresence initial={false}>
              {checked && (
                <motion.span
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"
                >
                  <Check className="size-3.5" />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}
