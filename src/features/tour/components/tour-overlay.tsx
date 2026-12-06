import { Check } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { AnchorRect } from "@/features/tour/lib/anchors";
import type { TourDef, TourState } from "@/features/tour/lib/model";
import { TOUR_POPOVER } from "@/features/tour/hooks/use-tour-running";
import { cn } from "@/lib/utils";

/** step: walking a step; done: 完成了; lost: the next control never came. */
export type TourPhase = "step" | "done" | "lost";

const pad = 6;
const gap = 12;
const edge = 12;
const phoneWidth = 640;
const cardWidth = 320;

/** What a software keyboard covers at the bottom (lib/keyboard-viewport keeps it on <html>). */
function keyboardInset() {
  const value = getComputedStyle(document.documentElement).getPropertyValue(
    "--dialog-viewport-bottom",
  );
  return Number.parseFloat(value) || 0;
}

/** Re-reads when the keyboard tracker updates its variables on <html>. */
function watchKeyboard(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  return () => observer.disconnect();
}

/** True while a software keyboard is up: the person is typing, so the popover steps aside. */
function useKeyboardUp() {
  return useSyncExternalStore(
    watchKeyboard,
    () => keyboardInset() > 0,
    () => false,
  );
}

/** The open panel (a sheet or dialog) holding the control, if any. */
function panelAround(rect: AnchorRect) {
  const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  return hit?.closest('[role="dialog"]')?.getBoundingClientRect() ?? null;
}

/**
 * A control inside an open panel (a sheet) on a wide screen: the popover sits beside the
 * panel, level with the control, so it never covers the panel's own choices.
 */
function besidePanel(rect: AnchorRect, height: number): CSSProperties | null {
  const box = panelAround(rect);
  if (!box) return null;
  if (box.width > window.innerWidth * 0.7) return null;
  const top = Math.min(Math.max(edge, rect.y - pad), window.innerHeight - height - edge);
  if (box.left - gap - cardWidth >= edge)
    return { top, left: box.left - gap - cardWidth, width: cardWidth };
  if (box.right + gap + cardWidth <= window.innerWidth - edge)
    return { top, left: box.right + gap, width: cardWidth };
  return null;
}

/**
 * Where the popover goes: beside an open panel, in the corner for a form step, else under the
 * control, or over it when there is no room. On phones it sits above a sheet that leaves room,
 * else above the tab bar, unless the control itself is down there. Without a control (waiting,
 * finished) it sits at the bottom.
 */
function placement(rect: AnchorRect | null, height: number, form = false): CSSProperties {
  const width = window.innerWidth;
  const viewport = window.innerHeight;
  if (width < phoneWidth || !rect) {
    // A sheet that leaves room above it: the popover goes there, off the sheet's choices.
    const sheet = rect && panelAround(rect);
    if (sheet && sheet.top - gap - height >= edge)
      return { top: sheet.top - gap - height, left: edge, right: edge };
    // Above the keyboard while one is up; else above the tab bar, which stays usable (a sheet
    // over the page covers it anyway).
    const keyboard = keyboardInset();
    const bar =
      sheet || keyboard
        ? null
        : document.querySelector('nav[aria-label="快速導覽"]')?.getBoundingClientRect();
    const barHeight = bar && bar.height > 0 ? Math.max(0, viewport - bar.top) : 0;
    const floor = keyboard || barHeight;
    const bottom = floor
      ? { bottom: floor + gap }
      : { bottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" };
    const covered = rect && rect.y + rect.height + pad > viewport - floor - gap - height - gap;
    return covered
      ? { top: "calc(env(safe-area-inset-top) + 0.75rem)", left: edge, right: edge }
      : rect
        ? { ...bottom, left: edge, right: edge }
        : { ...bottom, left: "50%", width: cardWidth, marginLeft: -cardWidth / 2 };
  }
  const beside = besidePanel(rect, height);
  if (beside) return beside;
  // A form step: the popover waits in the bottom corner, off the fields being filled in.
  const corner = {
    left: width - cardWidth - edge,
    top: viewport - keyboardInset() - height - edge,
  };
  const clear = rect.x + rect.width + pad < corner.left || rect.y + rect.height + pad < corner.top;
  if (form && clear) return { ...corner, width: cardWidth };
  const below = rect.y + rect.height + pad + gap;
  const top =
    below + height <= viewport - edge ? below : Math.max(edge, rect.y - pad - gap - height);
  const left = Math.min(Math.max(edge, rect.x - pad), width - cardWidth - edge);
  return { top, left, width: cardWidth };
}

/**
 * The spotlight and the popover. The spotlight is a fixed frame over the control whose huge
 * shadow dims the rest; it never takes pointer events, so the page underneath stays usable.
 * The popover announces each step politely and always offers 結束導覽.
 */
export function TourOverlay({
  def,
  state,
  rect,
  cover = null,
  phase,
  onNext,
  onEnd,
}: {
  def: TourDef;
  state: TourState;
  rect: AnchorRect | null;
  /**
   * The top of a dialog opened over the page: the ring stays, the dimming goes, and the
   * popover moves above the dialog.
   */
  cover?: number | null;
  phase: TourPhase;
  onNext: () => void;
  onEnd: () => void;
}) {
  const reduced = useReducedMotion();
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(140);
  const typing = useKeyboardUp();
  const step = def.steps[state.index];
  useLayoutEffect(() => {
    const element = card.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [state.index, phase]);
  if (typeof document === "undefined" || !step) return null;

  const spotlight =
    phase === "step" && rect ? (
      <m.div
        key={`spot-${state.index}`}
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? 0 : 0.2 }}
        className={cn(
          "pointer-events-none fixed top-0 left-0 z-[85] rounded-xl ring-2 ring-marker",
          cover === null && !step.form && "shadow-[0_0_0_200vmax_rgb(16_26_16/0.32)]",
        )}
        style={{
          width: rect.width + pad * 2,
          height: rect.height + pad * 2,
          transform: `translate(${rect.x - pad}px, ${rect.y - pad}px)`,
        }}
      />
    ) : null;

  const text =
    phase === "done" ? (
      <p className="flex items-center gap-2 text-[15px] font-semibold">
        <m.span
          initial={reduced ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="grid size-6 place-items-center rounded-full bg-success text-white"
        >
          <Check className="size-3.5" strokeWidth={3} aria-hidden />
        </m.span>
        完成了
      </p>
    ) : phase === "lost" ? (
      <p className="text-[14px]">找不到下一步，導覽已結束。</p>
    ) : (
      <>
        <p className="text-[12px] text-muted-foreground">
          {def.title} · 第 {state.index + 1} 步，共 {def.steps.length} 步
        </p>
        <p className="mt-1 text-[16px] font-semibold">{step.title}</p>
        {step.body && (
          <p className="mt-0.5 text-[14px] text-pretty text-muted-foreground">{step.body}</p>
        )}
      </>
    );

  return createPortal(
    <>
      {spotlight}
      <m.div
        // A fresh node per step: modal dialogs opened meanwhile hide what existed before them.
        key={`card-${state.index}-${phase}`}
        ref={card}
        {...{ [TOUR_POPOVER]: "" }}
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
        // While typing, the popover steps aside (the ring stays) and returns with the keyboard.
        animate={typing ? { opacity: 0, y: 6 } : { opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "fixed z-[90] rounded-2xl bg-popover p-4 text-popover-foreground shadow-float",
          typing ? "pointer-events-none" : "pointer-events-auto",
        )}
        style={
          // Phones: a dialog over the page takes the width, so the popover goes above it.
          phase === "step" && cover !== null && window.innerWidth < phoneWidth
            ? { top: Math.max(edge, cover - gap - height), left: edge, right: edge }
            : placement(phase === "step" ? rect : null, height, step.form)
        }
      >
        <output aria-live="polite" className="block">
          {text}
        </output>
        {phase === "step" && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onEnd}
              className="-ml-2 h-9 rounded-full px-2 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              結束導覽
            </button>
            {step.until.kind === "next" && (
              <button
                type="button"
                onClick={onNext}
                className="h-9 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:outline-primary-foreground focus-visible:-outline-offset-4"
              >
                下一步
              </button>
            )}
          </div>
        )}
      </m.div>
    </>,
    document.body,
  );
}
