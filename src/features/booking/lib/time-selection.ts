/**
 * Selecting a time range on the day/week grid, as pure steps so the gestures can be tested.
 * Times are epoch milliseconds snapped to 15-minute slots; a drag stores the slot it started
 * on (anchor) and the slot under the pointer (current), either way round.
 */
export const slot = 15 * 60_000;
/** A long press released without dragging selects an hour, as on the iPhone. */
export const tapLength = 60 * 60_000;

export type Range = { startsAt: number; endsAt: number };
export type Drag = {
  anchor: number;
  current: number;
  /** Still a tap: the pointer has not left the slot it pressed. */
  tap: boolean;
};

export const snapDown = (at: number) => Math.floor(at / slot) * slot;

/** A fresh drag from the pressed slot. */
export function startDrag(at: number): Drag {
  const pressed = snapDown(at);
  return { anchor: pressed, current: pressed, tap: true };
}

/**
 * Drag from a selection's edge handle: the opposite edge stays put and the pressed edge
 * follows the pointer (and may cross over).
 */
export function resizeDrag(selected: Range, edge: "start" | "end"): Drag {
  const first = snapDown(selected.startsAt);
  const last = Math.max(first, snapDown(selected.endsAt - 1));
  return edge === "end"
    ? { anchor: first, current: last, tap: false }
    : { anchor: last, current: first, tap: false };
}

/**
 * Once the pointer leaves the pressed slot, or has visibly moved (`dragged`), the drag is no
 * longer a tap, even if it returns: a deliberate short drag selects 15 minutes.
 */
export function moveDrag(drag: Drag, at: number, dragged = false): Drag {
  const current = snapDown(at);
  const tap = drag.tap && !dragged && current === drag.anchor;
  if (current === drag.current && tap === drag.tap) return drag;
  return { ...drag, current, tap };
}

/**
 * The range a drag covers, clamped to the day. A tap gets `defaultLength` (an hour when
 * released; a mouse shows just its slot while still pressed).
 */
export function dragRange(drag: Drag, dayEnd: number, defaultLength = tapLength): Range {
  const startsAt = Math.min(drag.anchor, drag.current);
  const endsAt = drag.tap
    ? drag.anchor + Math.max(defaultLength, slot)
    : Math.max(drag.anchor, drag.current) + slot;
  return { startsAt, endsAt: Math.min(endsAt, dayEnd) };
}

export const contains = (range: Range | null, at: number) =>
  Boolean(range && at >= range.startsAt && at < range.endsAt);

/**
 * What releasing the pointer means. A press inside the kept selection that never moved is a
 * tap on it (open it); any other drag, including one started inside, draws a new range.
 */
export function finishDrag(
  drag: Drag,
  options: {
    dayEnd: number;
    selected: Range | null;
    pressedInside: boolean;
    /** What a tap selects: an hour after a held touch; a mouse click keeps its slot. */
    defaultLength?: number;
  },
): { kind: "open" } | { kind: "select"; range: Range } {
  if (drag.tap && options.pressedInside && options.selected) return { kind: "open" };
  return { kind: "select", range: dragRange(drag, options.dayEnd, options.defaultLength) };
}
