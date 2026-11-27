import { useEffect, useReducer, useRef } from "react";
import { Check, Loader2 } from "lucide-react";
import {
  holdDuration,
  holdStep,
  initialHold,
  type HoldEvent,
  type HoldState,
} from "@/features/workspace/lib/deletion-friction";
import { cn } from "@/lib/utils";

type Status = "idle" | "working" | "done";

function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Haptics are a nicety; unsupported browsers simply stay silent.
  }
}

/**
 * Press and hold to delete. The red fill grows inside the button while it is held and
 * retracts when released early; the label inverts as the fill passes. Space or Enter can be
 * held the same way. Phones that support it get a short tick at the start and on completion.
 * The fill follows the finger, so it stays under reduced motion; only the easing goes.
 */
export function HoldButton({
  label = "按住刪除",
  status = "idle",
  doneLabel = "已刪除",
  workingLabel = "刪除中…",
  describedBy,
  reduced,
  onConfirm,
  onEarlyRelease,
}: {
  label?: string;
  status?: Status;
  doneLabel?: string;
  workingLabel?: string;
  describedBy?: string;
  reduced: boolean;
  onConfirm: () => void;
  onEarlyRelease?: () => void;
}) {
  const [hold, dispatch] = useReducer(
    (state: HoldState, event: HoldEvent) => holdStep(state, event),
    initialHold,
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmRef = useRef(onConfirm);
  const earlyRef = useRef(onEarlyRelease);
  useEffect(() => {
    confirmRef.current = onConfirm;
    earlyRef.current = onEarlyRelease;
  });

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEffect(() => {
    if (hold.phase === "confirmed") {
      buzz([12, 40, 18]);
      confirmRef.current();
    }
    if (hold.releasedEarly) earlyRef.current?.();
  }, [hold.phase, hold.releasedEarly]);

  const locked = status !== "idle";

  function press() {
    if (locked || hold.phase !== "idle") return;
    const at = Date.now();
    dispatch({ type: "press", at });
    buzz(8);
    const tick = (wait: number) => {
      timer.current = setTimeout(() => {
        const now = Date.now();
        dispatch({ type: "elapse", at: now });
        // Timers can fire a little early; keep waiting for the remainder.
        if (now - at < holdDuration) tick(holdDuration - (now - at));
        else timer.current = null;
      }, wait);
    };
    tick(holdDuration);
  }
  function release() {
    if (hold.phase !== "holding") return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    dispatch({ type: "release", at: Date.now() });
  }

  const filled = locked || hold.phase !== "idle";
  const fill = {
    clipPath: filled ? "inset(0 0 0 0 round 9999px)" : "inset(0 100% 0 0 round 9999px)",
    transition:
      hold.phase === "holding"
        ? `clip-path ${holdDuration}ms linear`
        : reduced || locked
          ? "none"
          : "clip-path 220ms cubic-bezier(0.22, 1, 0.36, 1)",
  };
  const text = status === "done" ? doneLabel : status === "working" ? workingLabel : label;
  const content = (inverted: boolean) => (
    <span
      className={cn(
        "flex items-center justify-center gap-2",
        inverted ? "text-destructive-foreground" : "text-destructive",
      )}
    >
      {status === "working" ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : status === "done" ? (
        <Check className="size-4" aria-hidden />
      ) : null}
      {text}
    </span>
  );

  return (
    <button
      type="button"
      aria-describedby={describedBy}
      aria-disabled={locked || undefined}
      data-holding={hold.phase === "holding" || undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        press();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onBlur={release}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault();
          press();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") release();
      }}
      onClick={(event) => event.preventDefault()}
      onContextMenu={(event) => event.preventDefault()}
      className={cn(
        "relative inline-flex h-11 min-w-44 touch-none items-center justify-center overflow-hidden rounded-full bg-destructive/10 px-6 text-sm font-medium select-none [-webkit-touch-callout:none]",
        "outline-none focus-visible:ring-[3px] focus-visible:ring-destructive/25",
        !locked && "hover:bg-destructive/15 data-[holding]:bg-destructive/15",
      )}
    >
      {content(false)}
      <span
        aria-hidden
        className="absolute inset-0 grid place-items-center bg-destructive"
        style={fill}
      >
        {content(true)}
      </span>
    </button>
  );
}
