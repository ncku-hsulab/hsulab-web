import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { addDays, dayStart } from "@/features/booking/lib/calendar-view";
import {
  contains,
  finishDrag,
  moveDrag,
  resizeDrag,
  startDrag,
  tapLength,
  type Drag,
  type Range,
} from "@/features/booking/lib/time-selection";

/** How long a finger rests before a touch selects instead of scrolling. */
const holdDelay = 300;
/** Moving further than this before the hold completes means the finger is scrolling. */
const scrollSlop = 8;

/** Moving this far after pressing is a deliberate drag, not a resting finger's jitter. */
const dragSlop = 4;

export type GridDrag = {
  day: string;
  drag: Drag;
  pointer: "mouse" | "touch";
  inside: boolean;
  /** Where the drag started on screen. */
  y: number;
};

const bounds = (day: string) => ({
  start: dayStart(day).getTime(),
  end: dayStart(addDays(day, 1)).getTime(),
});

function timeAt(event: PointerEvent<HTMLElement>, column: HTMLElement, day: string) {
  const rect = column.getBoundingClientRect();
  const ratio = Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 0.9999);
  const { start, end } = bounds(day);
  return start + ratio * (end - start);
}

/**
 * Pointer gestures for selecting time on the grid.
 * - Mouse: press and drag (a click keeps its 15 minutes; double-click selects an hour).
 * - Touch: rest the finger ≈0.3 s, then drag; a quick swipe still scrolls. With a kept
 *   selection (`tapToSelect`), a tap selects an hour there.
 * - A press inside the kept selection redraws once it moves (or, on touch, after the hold);
 *   a tap on it opens it. Its edge handles resize it.
 */
export function useGridSelection({
  scroller,
  selected,
  tapToSelect,
  onSelect,
  onOpenSelection,
  slot,
}: {
  scroller: RefObject<HTMLDivElement | null>;
  /** The booking unit, in ms: drags and taps snap to it. */
  slot: number;
  selected: Range | null;
  tapToSelect: boolean;
  onSelect: (range: Range) => void;
  onOpenSelection: () => void;
}) {
  const [drag, setDragState] = useState<GridDrag | null>(null);
  /** A touch resting on the grid, before it becomes a selection. */
  const [pressing, setPressing] = useState<{ day: string; at: number } | null>(null);
  const live = useRef<GridDrag | null>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const setDrag = (next: GridDrag | null) => {
    live.current = next;
    setDragState(next);
  };

  // While selecting by touch, the page must not scroll under the finger.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const block = (event: TouchEvent) => {
      if (live.current) event.preventDefault();
    };
    element.addEventListener("touchmove", block, { passive: false });
    return () => element.removeEventListener("touchmove", block);
  }, [scroller]);
  useEffect(
    () => () => {
      if (hold.current) window.clearTimeout(hold.current.timer);
    },
    [],
  );

  const clearHold = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
    setPressing(null);
  };
  const capture = (element: HTMLElement, pointerId: number) => {
    try {
      element.setPointerCapture(pointerId);
    } catch {
      // The pointer may already be gone.
    }
  };

  const column = (day: string) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      // Events are buttons of their own; the selection and read-only blocks let presses through.
      if (event.target !== event.currentTarget || event.button !== 0) return;
      const element = event.currentTarget;
      const at = timeAt(event, element, day);
      const inside = contains(selected, at);
      if (event.pointerType === "mouse") {
        capture(element, event.pointerId);
        setDrag({ day, drag: startDrag(at, slot), pointer: "mouse", inside, y: event.clientY });
        return;
      }
      const pointerId = event.pointerId;
      const y = event.clientY;
      setPressing({ day, at });
      hold.current = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(() => {
          hold.current = null;
          setPressing(null);
          navigator.vibrate?.(8);
          capture(element, pointerId);
          setDrag({ day, drag: startDrag(at, slot), pointer: "touch", inside: false, y });
        }, holdDelay),
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (hold.current) {
        const moved = Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y);
        if (moved > scrollSlop) clearHold();
        return;
      }
      const current = live.current;
      if (!current || current.day !== day) return;
      const next = moveDrag(
        current.drag,
        timeAt(event, event.currentTarget, day),
        slot,
        Math.abs(event.clientY - current.y) > dragSlop,
      );
      if (next !== current.drag) setDrag({ ...current, drag: next });
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      if (hold.current) {
        // A quick tap: open the selection under it, or (while arranging) select an hour.
        clearHold();
        const at = timeAt(event, event.currentTarget, day);
        if (contains(selected, at)) onOpenSelection();
        else if (tapToSelect) {
          const { end } = bounds(day);
          const startsAt = startDrag(at, slot).anchor;
          onSelect({ startsAt, endsAt: Math.min(startsAt + tapLength, end) });
        }
        return;
      }
      const current = live.current;
      if (!current) return;
      setDrag(null);
      const result = finishDrag(current.drag, {
        dayEnd: bounds(current.day).end,
        slot,
        selected,
        pressedInside: current.inside,
        defaultLength: current.pointer === "mouse" ? slot : tapLength,
      });
      if (result.kind === "open") onOpenSelection();
      else onSelect(result.range);
    },
    onPointerCancel() {
      clearHold();
      setDrag(null);
    },
  });

  /** Pressing a selection's edge handle resizes it, by mouse or finger, without a hold. */
  const handle = (edge: "start" | "end", day: string) => ({
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!selected || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const element = event.currentTarget.closest<HTMLElement>("[data-day]");
      if (!element) return;
      capture(element, event.pointerId);
      setDrag({
        day,
        drag: resizeDrag(selected, edge, slot),
        pointer: event.pointerType === "mouse" ? "mouse" : "touch",
        inside: false,
        y: event.clientY,
      });
    },
  });

  return { drag, pressing, column, handle };
}
