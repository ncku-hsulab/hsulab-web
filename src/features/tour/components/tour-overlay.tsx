import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { AnchorRect } from "@/features/tour/lib/anchors";
import type { TourDef, TourState } from "@/features/tour/lib/model";
import { TOUR_POPOVER } from "@/features/tour/hooks/use-tour-running";

/** step: walking a step; done: 完成了; lost: the next control never came. */
export type TourPhase = "step" | "done" | "lost";

const pad = 6;
const gap = 12;
const edge = 12;
const phoneWidth = 640;
const cardWidth = 320;

/**
 * Where the popover goes: under the control, or over it when there is no room. On phones it
 * sits above the bottom safe area, unless the control itself is down there. Without a
 * control (waiting, finished) it sits at the bottom.
 */
function placement(rect: AnchorRect | null, height: number): CSSProperties {
  const width = window.innerWidth;
  const viewport = window.innerHeight;
  const bottom = { bottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" };
  if (width < phoneWidth || !rect) {
    const covered = rect && rect.y + rect.height + pad > viewport - height - gap * 3;
    return covered
      ? { top: "calc(env(safe-area-inset-top) + 0.75rem)", left: edge, right: edge }
      : rect
        ? { ...bottom, left: edge, right: edge }
        : { ...bottom, left: "50%", width: cardWidth, marginLeft: -cardWidth / 2 };
  }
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
  phase,
  onNext,
  onEnd,
}: {
  def: TourDef;
  state: TourState;
  rect: AnchorRect | null;
  phase: TourPhase;
  onNext: () => void;
  onEnd: () => void;
}) {
  const reduced = useReducedMotion();
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(140);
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
      <motion.div
        key={`spot-${state.index}`}
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? 0 : 0.2 }}
        className="pointer-events-none fixed top-0 left-0 z-[85] rounded-xl ring-2 ring-marker shadow-[0_0_0_200vmax_rgb(16_26_16/0.32)]"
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
        <motion.span
          initial={reduced ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="grid size-6 place-items-center rounded-full bg-success text-white"
        >
          <Check className="size-3.5" strokeWidth={3} aria-hidden />
        </motion.span>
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
      <motion.div
        // A fresh node per step: modal dialogs opened meanwhile hide what existed before them.
        key={`card-${state.index}-${phase}`}
        ref={card}
        {...{ [TOUR_POPOVER]: "" }}
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-auto fixed z-[90] rounded-2xl bg-popover p-4 text-popover-foreground shadow-float"
        style={placement(phase === "step" ? rect : null, height)}
      >
        <output aria-live="polite" className="block">
          {text}
        </output>
        {phase === "step" && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onEnd}
              className="-ml-2 h-9 rounded-full px-2 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              結束導覽
            </button>
            {step.until.kind === "next" && (
              <button
                type="button"
                onClick={onNext}
                className="h-9 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                下一步
              </button>
            )}
          </div>
        )}
      </motion.div>
    </>,
    document.body,
  );
}
