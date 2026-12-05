import { useLocation, useRouter } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  advance,
  atStart,
  isRunning,
  located,
  startState,
  tourAllowed,
  type TourEvent,
  type TourId,
  type TourState,
  type TourWho,
} from "@/features/tour/lib/model";
import { tourById, tours } from "@/features/tour/lib/tours";
import { registerTourController } from "@/features/tour/lib/tour-api";
import {
  anchorRect,
  anchorSelector,
  findAnchor,
  focusAnchor,
  revealAnchor,
  sameRect,
  type AnchorRect,
} from "@/features/tour/lib/anchors";
import { TOUR_RUNNING } from "@/features/tour/hooks/use-tour-running";
import { TourOverlay, type TourPhase } from "./tour-overlay";

/** The top edge of an open dialog that does not hold the control, such as a confirmation. */
function dialogOver(element: HTMLElement): number | null {
  const dialogs = document.querySelectorAll('[role="dialog"],[role="alertdialog"]');
  const top = dialogs[dialogs.length - 1];
  return top && !top.contains(element) ? Math.round(top.getBoundingClientRect().top) : null;
}

/** How long a step waits for its control: pages load; optional controls may never come. */
const anchorWait = { required: 10_000, optional: 3_000 };
const doneShown = 1_500;
const lostShown = 2_500;

type TourContextValue = {
  state: TourState | null;
  available: (id: TourId) => boolean;
  start: (id: TourId) => boolean;
  end: () => void;
};

const TourContext = createContext<TourContextValue | null>(null);

/** The running tour, if any (the getting-started screen and card wait for it). */
export const useTourState = () => useContext(TourContext)?.state ?? null;
export const useTourRunningState = () => isRunning(useTourState());

/** Whether this person can take a tour here (false outside the workspace). */
export function useTourAvailable(id: TourId) {
  return useContext(TourContext)?.available(id) ?? false;
}

/** The tours this person can take, in order. */
export function useAvailableTours() {
  const value = useContext(TourContext);
  return value ? tours.filter((tour) => value.available(tour.id)) : [];
}

export function useStartTour() {
  return useContext(TourContext)?.start ?? (() => false);
}

/**
 * Runs task tours in the workspace: one at a time, started by `startTour(id)`, a TourLink or
 * `?tour=<id>` on any page. Each step waits for its control, spotlights it, moves focus to it
 * and goes on when the person does what the step asks.
 */
export function TourProvider({ who, children }: { who: TourWho; children: ReactNode }) {
  const router = useRouter();
  const location = useLocation();
  const [state, setState] = useState<TourState | null>(null);
  const [rect, setRect] = useState<AnchorRect | null>(null);
  const [phase, setPhase] = useState<TourPhase>("step");
  // A dialog opened over the step (a confirmation): where its top is, so the spotlight stops
  // dimming it and the popover moves off it.
  const [cover, setCover] = useState<number | null>(null);
  const stateRef = useRef<TourState | null>(null);
  const level = who.level;

  const commit = useCallback((next: TourState | null) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const dispatch = useCallback(
    (event: TourEvent) => {
      const current = stateRef.current;
      if (!current) return;
      const def = tourById(current.id);
      if (!def) return commit(null);
      const next = advance(def, current, event);
      if (next === current) return;
      if (next.status === "ended" && event.type === "timeout") setPhase("lost");
      else if (next.status === "ended") return commit(null);
      else if (next.status === "done") setPhase("done");
      commit(next);
    },
    [commit],
  );

  const available = useCallback(
    (id: TourId) => {
      const def = tourById(id);
      return Boolean(def && tourAllowed(def, { level }));
    },
    [level],
  );

  const start = useCallback(
    (id: TourId) => {
      const def = tourById(id);
      if (!def || !tourAllowed(def, { level })) return false;
      const here = router.state.location;
      if (!atStart(def.start, { pathname: here.pathname, search: here.searchStr }))
        void router.navigate({ href: def.start });
      setPhase("step");
      setRect(null);
      commit(startState(id));
      return true;
    },
    [router, commit, level],
  );

  const end = useCallback(() => dispatch({ type: "end" }), [dispatch]);

  useEffect(() => registerTourController({ start, available }), [start, available]);

  // ?tour=<id> on any page starts that tour; the parameter is removed once read.
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("tour");
    if (!id) return;
    url.searchParams.delete("tour");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    const def = tourById(id);
    // oxlint-disable-next-line react/set-state-in-effect -- the address asked for a tour
    if (def) start(def.id);
  }, [location.searchStr, start]);

  // The address is one of the things a step can wait for.
  useEffect(() => {
    dispatch({ type: "path", pathname: `${location.pathname}${location.searchStr}` });
  }, [location.pathname, location.searchStr, dispatch]);

  const running = isRunning(state);
  useEffect(() => {
    if (!running) return;
    document.documentElement.setAttribute(TOUR_RUNNING, "");
    return () => document.documentElement.removeAttribute(TOUR_RUNNING);
  }, [running]);

  // Each frame: find the step's control, follow it, and watch for what ends the step.
  const stepKey = running && state ? `${state.id}:${state.index}` : null;
  useEffect(() => {
    if (!stepKey) return;
    const current = stateRef.current!;
    const def = tourById(current.id)!;
    const step = def.steps[current.index]!;
    const later = def.steps[current.index + 1];
    let waitingSince = performance.now();
    let seen = false;
    let release: (() => void) | null = null;
    let frame = 0;

    const check = () => {
      // Both checks can run before React moves on: only the step still on screen acts.
      const live = stateRef.current;
      if (!live || live.id !== current.id || live.index !== current.index) return;
      const now = performance.now();
      // Time away from the tab does not count as waiting for the control.
      if (document.hidden) {
        waitingSince = now;
        return;
      }
      const element = findAnchor(step.anchor);
      if (step.until.kind === "visible" && findAnchor(step.until.anchor))
        return dispatch({ type: "visible", anchor: step.until.anchor });
      if (step.until.kind === "gone" && seen && !element)
        return dispatch({ type: "gone", anchor: step.anchor });
      if (element) {
        waitingSince = now;
        if (!seen) {
          seen = true;
          revealAnchor(element);
          // A form step leaves focus in the form the person is filling in.
          if (!step.form) release = focusAnchor(element);
        }
      } else {
        // An optional control gives way as soon as the next step's control is on screen.
        const skip = step.optional && later && findAnchor(later.anchor);
        const limit = step.optional ? anchorWait.optional : anchorWait.required;
        if (skip || now - waitingSince > limit) return dispatch({ type: "timeout" });
      }
      const nextState = stateRef.current && located(stateRef.current, Boolean(element));
      if (nextState && nextState !== stateRef.current) commit(nextState);
      const nextRect = element ? anchorRect(element) : null;
      setRect((previous) => (sameRect(previous, nextRect) ? previous : nextRect));
      setCover(element ? dialogOver(element) : null);
    };
    // Every frame while the page is painted; a slower check covers throttled frames.
    const tick = () => {
      frame = requestAnimationFrame(tick);
      check();
    };
    frame = requestAnimationFrame(tick);
    const backup = window.setInterval(check, 250);

    // The person's own click on the control.
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(anchorSelector(step.anchor)))
        dispatch({ type: "click", anchor: step.anchor });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dispatch({ type: "end" });
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(backup);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey);
      release?.();
    };
  }, [stepKey, dispatch, commit]);

  // The last step shows 完成了 for a moment; a lost control says so, then the tour leaves.
  const finished = state?.status === "done" || state?.status === "ended";
  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => commit(null), phase === "lost" ? lostShown : doneShown);
    return () => window.clearTimeout(timer);
  }, [finished, phase, commit]);

  const value = useMemo(() => ({ state, available, start, end }), [state, available, start, end]);
  const def = state ? tourById(state.id) : undefined;

  return (
    <TourContext.Provider value={value}>
      {children}
      {state && def && (
        <TourOverlay
          def={def}
          state={state}
          rect={running ? rect : null}
          cover={cover}
          phase={running ? "step" : phase}
          onNext={() => dispatch({ type: "next" })}
          onEnd={end}
        />
      )}
    </TourContext.Provider>
  );
}
