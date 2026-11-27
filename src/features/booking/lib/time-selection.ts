/**
 * Selecting a time range on the day/week grid, as pure steps so the gestures can be tested.
 * Times are epoch milliseconds snapped to slots of the site's booking unit (`slot`, in ms);
 * a drag stores the slot it started on (anchor) and the slot under the pointer (current),
 * either way round.
 */
/** The booking unit admins choose from; 30 minutes unless changed in 系統設定. */
export const slotChoices = [15, 30, 60] as const;
export type SlotMinutes = (typeof slotChoices)[number];
export const defaultSlotMinutes: SlotMinutes = 30;
/** A long press released without dragging selects an hour, as on the iPhone. */
export const tapLength = 60 * 60_000;

export type Range = { startsAt: number; endsAt: number };
export type Drag = {
  anchor: number;
  current: number;
  /** Still a tap: the pointer has not left the slot it pressed. */
  tap: boolean;
};

export const snapDown = (at: number, slot: number) => Math.floor(at / slot) * slot;

/** A fresh drag from the pressed slot. */
export function startDrag(at: number, slot: number): Drag {
  const pressed = snapDown(at, slot);
  return { anchor: pressed, current: pressed, tap: true };
}

/**
 * Drag from a selection's edge handle: the opposite edge stays put and the pressed edge
 * follows the pointer (and may cross over).
 */
export function resizeDrag(selected: Range, edge: "start" | "end", slot: number): Drag {
  const first = snapDown(selected.startsAt, slot);
  const last = Math.max(first, snapDown(selected.endsAt - 1, slot));
  return edge === "end"
    ? { anchor: first, current: last, tap: false }
    : { anchor: last, current: first, tap: false };
}

/**
 * Once the pointer leaves the pressed slot, or has visibly moved (`dragged`), the drag is no
 * longer a tap, even if it returns: a deliberate short drag selects one slot.
 */
export function moveDrag(drag: Drag, at: number, slot: number, dragged = false): Drag {
  const current = snapDown(at, slot);
  const tap = drag.tap && !dragged && current === drag.anchor;
  if (current === drag.current && tap === drag.tap) return drag;
  return { ...drag, current, tap };
}

/**
 * The range a drag covers, clamped to the day. A tap gets `defaultLength` (an hour when
 * released; a mouse shows just its slot while still pressed).
 */
export function dragRange(
  drag: Drag,
  dayEnd: number,
  slot: number,
  defaultLength = tapLength,
): Range {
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
    slot: number;
    selected: Range | null;
    pressedInside: boolean;
    /** What a tap selects: an hour after a held touch; a mouse click keeps its slot. */
    defaultLength?: number;
  },
): { kind: "open" } | { kind: "select"; range: Range } {
  if (drag.tap && options.pressedInside && options.selected) return { kind: "open" };
  return {
    kind: "select",
    range: dragRange(drag, options.dayEnd, options.slot, options.defaultLength),
  };
}
