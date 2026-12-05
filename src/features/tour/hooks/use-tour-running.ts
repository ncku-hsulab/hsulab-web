import { useState, useSyncExternalStore } from "react";

/** Set on <html> while a task tour runs. */
export const TOUR_RUNNING = "data-tour-running";
/** Marks the tour's own popover, so panels do not treat using it as a click outside. */
export const TOUR_POPOVER = "data-tour-popover";

export const tourRunningNow = () =>
  typeof document !== "undefined" && document.documentElement.hasAttribute(TOUR_RUNNING);

/**
 * Whether a task tour is on screen. Panels it opens stay non-modal meanwhile, so the tour's
 * popover outside them keeps its clicks.
 */
export function useTourRunning() {
  return useSyncExternalStore(
    (onChange) => {
      const observer = new MutationObserver(onChange);
      observer.observe(document.documentElement, { attributeFilter: [TOUR_RUNNING] });
      return () => observer.disconnect();
    },
    tourRunningNow,
    () => false,
  );
}

/** Radix panels: using the tour's popover is not an interaction outside them. */
export function keepOpenForTour(event: { target: EventTarget | null; preventDefault: () => void }) {
  if (event.target instanceof Element && event.target.closest(`[${TOUR_POPOVER}]`))
    event.preventDefault();
}

/**
 * Whether a panel opening now should be modal: not while a tour runs. Kept as it was when the
 * panel opened, so a tour ending meanwhile never swaps the open panel's focus handling.
 */
export function usePanelModal(open: boolean) {
  const touring = useTourRunning();
  const [state, setState] = useState({ open, modal: !touring });
  if (state.open !== open) setState({ open, modal: open ? !touring : state.modal });
  return state.open === open ? state.modal : open ? !touring : state.modal;
}
