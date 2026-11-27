/**
 * How much friction a destructive action gets. The same rule is written up in README
 * ("Confirmations and deletion"):
 *
 * - none: undoable or not yet saved (moving a row, removing an unsaved item) — no dialog.
 * - confirm: only the named record is affected — one dialog, action named by its verb.
 * - hold: other data goes with it or changes (a cascade), or many occurrences at once —
 *   review the cascade, then press and hold to delete.
 *
 * Deleting is never blocked at any level; friction only decides how deliberate it is.
 */
export type Friction = "none" | "confirm" | "hold";

export type DeletionImpact = {
  removed: string[];
  changed: string[];
  /** A feature may state the level when the lists alone do not show it. */
  level?: Exclude<Friction, "none">;
};

export function deletionFriction(impact: DeletionImpact): Exclude<Friction, "none"> {
  if (impact.level) return impact.level;
  return impact.removed.length > 1 || impact.changed.length > 0 ? "hold" : "confirm";
}

/** Press-and-hold confirmation, kept pure so the timing rules are testable. */
export type HoldState = {
  phase: "idle" | "holding" | "confirmed";
  startedAt: number | null;
  /** Released before the hold completed; the UI explains that nothing was deleted. */
  releasedEarly: boolean;
};

export type HoldEvent =
  | { type: "press"; at: number }
  | { type: "release"; at: number }
  | { type: "elapse"; at: number }
  | { type: "reset" };

export const holdDuration = 1000;
export const initialHold: HoldState = { phase: "idle", startedAt: null, releasedEarly: false };

export function holdStep(state: HoldState, event: HoldEvent, duration = holdDuration): HoldState {
  if (event.type === "reset") return initialHold;
  if (state.phase === "confirmed") return state;
  if (event.type === "press")
    return state.phase === "holding"
      ? state
      : { phase: "holding", startedAt: event.at, releasedEarly: false };
  if (state.phase !== "holding" || state.startedAt === null) return state;
  const done = event.at - state.startedAt >= duration;
  if (done) return { phase: "confirmed", startedAt: state.startedAt, releasedEarly: false };
  // A timer firing early (throttled tab) keeps holding; a release cancels.
  return event.type === "release" ? { ...initialHold, releasedEarly: true } : state;
}

/** 0 → 1 fill for the hold button at a moment. */
export function holdProgress(state: HoldState, now: number, duration = holdDuration): number {
  if (state.phase === "confirmed") return 1;
  if (state.phase !== "holding" || state.startedAt === null) return 0;
  return Math.min(1, Math.max(0, (now - state.startedAt) / duration));
}
