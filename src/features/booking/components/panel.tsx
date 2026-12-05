import { ChevronLeft, Loader2, X } from "lucide-react";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import { Dialog } from "radix-ui";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { keepOpenForTour, usePanelModal } from "@/features/tour/hooks/use-tour-running";
import { useMediaQuery } from "@/hooks/use-media-query";
import { keyboardTransition } from "@/lib/keyboard-viewport";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";

const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };

export type PanelPage = {
  key: string;
  title: string;
  content: ReactNode;
  /** The page's explanation, behind an ⓘ beside the title. */
  info?: ReactNode;
  /**
   * A form, as on iOS: 取消 and its confirming action sit on the title's line
   * (`PanelNavActions`) in place of the back and close buttons.
   */
  form?: boolean;
};

const footerClass =
  "px-4 pt-2 pb-4 lg:px-5 [&_[data-slot=button]]:h-11 [&_[data-slot=button]]:rounded-xl";
const FooterSlot = createContext<HTMLElement | null>(null);

/** Puts a page's own actions (which need its state) in the panel's footer. */
export function PanelFooter({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlot);
  return slot && createPortal(<div className={footerClass}>{children}</div>, slot);
}

type NavSlots = { leading: HTMLElement | null; trailing: HTMLElement | null };
const NavSlot = createContext<NavSlots>({ leading: null, trailing: null });

/** A form page's 取消 (leading) and confirming action (trailing), on the panel's title line. */
export function PanelNavActions({ cancel, confirm }: { cancel: ReactNode; confirm: ReactNode }) {
  const { leading, trailing } = useContext(NavSlot);
  return (
    <>
      {leading && createPortal(cancel, leading)}
      {trailing && createPortal(confirm, trailing)}
    </>
  );
}

/** A text button on the panel's title line: 取消 is plain, the confirming action is bold. */
export function PanelNavButton({
  strong,
  busy,
  className,
  children,
  disabled,
  ...props
}: ComponentProps<"button"> & { strong?: boolean; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onPointerDown={(event) => event.stopPropagation()}
      className={cn(
        "inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-[16px] text-primary transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:text-muted-foreground/60 disabled:hover:bg-transparent dark:text-foreground",
        strong && "font-semibold",
        className,
      )}
    >
      {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
      {children}
    </button>
  );
}

/** Scrolls a focused field into view inside the page, above the keyboard when it is up. */
function revealFocused(scroller: HTMLElement) {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !scroller.contains(field)) return;
  if (!field.matches("input, textarea, select, [contenteditable]")) return;
  const margin = 16;
  const box = field.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  if (box.bottom > view.bottom - margin) scroller.scrollTop += box.bottom - view.bottom + margin;
  else if (box.top < view.top + margin) scroller.scrollTop -= view.top + margin - box.top;
}

/** A page's scrolling content, above the footer a page may portal in (`PanelFooter`). */
function PageBody({ page }: { page: PanelPage }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // The keyboard shrinks the sheet; the field being typed in stays in sight.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let frame = 0;
    const reveal = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => revealFocused(element));
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(element);
    element.addEventListener("focusin", reveal);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      element.removeEventListener("focusin", reveal);
    };
  }, []);
  return (
    <FooterSlot value={slot}>
      <div
        ref={scroller}
        className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-4 pb-4 lg:px-5"
      >
        {page.content}
      </div>
      <div ref={setSlot} className="shrink-0" />
    </FooterSlot>
  );
}

/**
 * The calendar's one overlay: a bottom sheet on phones (drag the handle down to close)
 * and a side panel on wide screens. It holds a stack of pages; pushing slides the next
 * page in from the right, going back slides it out, and the header title follows.
 */
export function Panel({
  open,
  onClose,
  pages,
  onBack,
  label,
}: {
  open: boolean;
  onClose: () => void;
  /** The stack, root first; the last page is shown. */
  pages: PanelPage[];
  onBack: () => void;
  label: string;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const reduced = useReducedMotion();
  const drag = useDragControls();
  const surface = useRef<HTMLDivElement>(null);
  // While the guided tour points into the panel, its note must keep focus: no trap.
  const modal = usePanelModal(open);
  const page = pages.at(-1);
  // Pages slide by depth: deeper pages come from the right, going back from the left.
  const [last, setLast] = useState({ depth: pages.length, direction: 1 });
  if (last.depth !== pages.length)
    setLast({ depth: pages.length, direction: pages.length > last.depth ? 1 : -1 });
  const direction = last.direction;
  const offset = reduced ? 0 : 36;
  const [leading, setLeading] = useState<HTMLElement | null>(null);
  const [trailing, setTrailing] = useState<HTMLElement | null>(null);
  // On phones the sheet sits on the visible area: above the keyboard, never past the screen,
  // easing with it (lib/keyboard-viewport keeps the variables current).
  const sheetStyle = desktop
    ? undefined
    : ({
        ...keyboardTransition("bottom, max-height, padding-bottom"),
        "--sheet-max": "calc(var(--dialog-viewport-height, 100dvh) * 0.92)",
        // The home indicator's inset, unless the keyboard already covers it.
        "--sheet-pb":
          "max(0px, calc(env(safe-area-inset-bottom) - var(--dialog-viewport-bottom, 0px)))",
        bottom: "var(--dialog-viewport-bottom, 0px)",
      } as CSSProperties);
  const title = page && (
    <div className="relative min-w-0 overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        <motion.div
          key={page.key}
          custom={direction}
          initial={{ opacity: 0, x: direction * (offset / 2) }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -direction * (offset / 2) }}
          transition={spring}
        >
          <Dialog.Title className="truncate text-[15px] font-semibold">{page.title}</Dialog.Title>
        </motion.div>
      </AnimatePresence>
    </div>
  );

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()} modal={modal}>
      <AnimatePresence>
        {open && page && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.2 }}
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              forceMount
              aria-describedby={undefined}
              // The guided tour's popover sits outside the panel; using it must not close it.
              onInteractOutside={keepOpenForTour}
              onOpenAutoFocus={(event) => {
                // Not the ⓘ, the first button: the page's field, or on touch the panel itself
                // (focusing a field there would raise the keyboard).
                event.preventDefault();
                const field = window.matchMedia("(pointer: fine)").matches
                  ? surface.current?.querySelector<HTMLElement>("[data-autofocus]")
                  : null;
                (field ?? surface.current)?.focus({ preventScroll: true });
              }}
            >
              <motion.div
                ref={surface}
                className={cn(
                  "fixed z-50 flex flex-col overflow-hidden bg-background shadow-[0_24px_80px_-20px_rgb(16_26_16/0.35)] outline-none",
                  desktop
                    ? "inset-y-3 right-3 w-[26rem] rounded-3xl"
                    : "inset-x-0 max-h-(--sheet-max) rounded-t-3xl pb-(--sheet-pb)",
                )}
                style={sheetStyle}
                initial={
                  desktop ? { x: reduced ? 0 : 48, opacity: 0 } : { y: reduced ? 0 : "100%" }
                }
                animate={desktop ? { x: 0, opacity: 1 } : { y: 0 }}
                exit={
                  desktop
                    ? { x: reduced ? 0 : 48, opacity: 0, transition: { duration: 0.16 } }
                    : {
                        y: reduced ? 0 : "100%",
                        transition: { duration: 0.22, ease: [0.4, 0, 1, 1] },
                      }
                }
                transition={reduced ? { duration: 0 } : spring}
                drag={desktop || reduced ? false : "y"}
                dragControls={drag}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 120 || info.velocity.y > 600) onClose();
                }}
                aria-label={label}
              >
                {!desktop && (
                  <div
                    className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
                    onPointerDown={(event) => drag.start(event)}
                    aria-hidden
                  >
                    <span className="h-1.5 w-10 rounded-full bg-muted-foreground/25" />
                  </div>
                )}
                <NavSlot value={{ leading, trailing }}>
                  {page.form ? (
                    <header
                      className={cn(
                        "grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-2",
                        desktop && "h-16 px-3",
                      )}
                      onPointerDown={desktop ? undefined : (event) => drag.start(event)}
                    >
                      <div ref={setLeading} className="flex min-w-0 justify-start" />
                      <div className="flex min-w-0 items-center justify-center gap-0.5">
                        {title}
                        {page.info && (
                          <InfoTip key={page.key} label={`${page.title}說明`}>
                            {page.info}
                          </InfoTip>
                        )}
                      </div>
                      <div ref={setTrailing} className="flex min-w-0 justify-end" />
                    </header>
                  ) : (
                    <header
                      className={cn(
                        "flex h-12 shrink-0 items-center gap-1 px-4",
                        desktop && "h-16 px-5",
                      )}
                      onPointerDown={desktop ? undefined : (event) => drag.start(event)}
                    >
                      <AnimatePresence initial={false} mode="popLayout">
                        {pages.length > 1 && (
                          <motion.button
                            key="back"
                            type="button"
                            onClick={onBack}
                            onPointerDown={(event) => event.stopPropagation()}
                            aria-label={`返回${pages.at(-2)?.title ?? ""}`}
                            initial={{ opacity: 0, scale: 0.6 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.6 }}
                            transition={spring}
                            className="-ml-2 grid size-9 shrink-0 place-items-center rounded-full hover:bg-muted"
                          >
                            <ChevronLeft className="size-5" aria-hidden />
                          </motion.button>
                        )}
                      </AnimatePresence>
                      <motion.div
                        layout="position"
                        transition={spring}
                        className="flex min-w-0 flex-1 items-center gap-0.5"
                      >
                        {title}
                        {/* Outside the clipped title, so its focus ring is whole. */}
                        {page.info && (
                          <InfoTip key={page.key} label={`${page.title}說明`}>
                            {page.info}
                          </InfoTip>
                        )}
                      </motion.div>
                      <Dialog.Close
                        aria-label="關閉"
                        data-tour="panel-close"
                        onPointerDown={(event) => event.stopPropagation()}
                        className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-4" aria-hidden />
                      </Dialog.Close>
                    </header>
                  )}
                  <AutoHeight disabled={desktop}>
                    <AnimatePresence initial={false} mode="popLayout" custom={direction}>
                      <motion.div
                        key={page.key}
                        custom={direction}
                        initial={{ opacity: 0, x: direction * offset }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -direction * offset }}
                        transition={spring}
                        className="flex min-h-0 w-full flex-auto flex-col"
                      >
                        <PageBody page={page} />
                      </motion.div>
                    </AnimatePresence>
                  </AutoHeight>
                </NavSlot>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/**
 * On phones the sheet follows its page's height with a spring; desktop panels are full height.
 * Only the page's own changes spring: when the visible screen changes (the keyboard opening or
 * closing), the sheet takes its new size at once instead of growing back up like it opened.
 */
const capEase = keyboardTransition("max-height");

function AutoHeight({ children, disabled }: { children: ReactNode; disabled: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ height: number | "auto"; instant: boolean }>({
    height: "auto",
    instant: true,
  });
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element || disabled) return;
    let cap = getComputedStyle(element).maxHeight;
    const observer = new ResizeObserver(() => {
      const nextCap = getComputedStyle(element).maxHeight;
      const instant = nextCap !== cap;
      cap = nextCap;
      const height = element.offsetHeight;
      // Written before this frame paints, so the sheet never shows a frame at its old size.
      if (instant && outer.current) outer.current.style.height = `${height}px`;
      setSize({ height, instant });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [disabled]);
  if (disabled)
    return <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>;
  return (
    <motion.div
      ref={outer}
      initial={false}
      animate={{ height: size.height }}
      transition={reduced || size.instant ? { duration: 0 } : spring}
      className="relative max-h-[calc(var(--sheet-max)-4.5rem-var(--sheet-pb))] overflow-hidden"
      // The caps ease with the keyboard like the sheet, so its top edge never jumps.
      style={capEase}
    >
      {/* Capped like the sheet (less its handle, header and inset), so a long page scrolls
          inside instead of growing past the screen's edge. */}
      <div
        ref={inner}
        className="flex max-h-[calc(var(--sheet-max)-4.5rem-var(--sheet-pb))] min-h-0 flex-col"
        style={capEase}
      >
        {children}
      </div>
    </motion.div>
  );
}

/** A small stack hook for panels: push a page, go back, reset. */
export function usePanelStack<K extends string>() {
  const [stack, setStack] = useState<K[]>([]);
  return {
    stack,
    open: (key: K) => setStack([key]),
    push: (key: K) => setStack((current) => [...current, key]),
    back: () => setStack((current) => current.slice(0, -1)),
    close: () => setStack([]),
  };
}
