import { useState, useSyncExternalStore } from "react";

/**
 * Whether a guided tour is on screen. Panels it opens stay non-modal meanwhile, so the
 * tour's note outside them keeps its focus and clicks.
 */
export function useTourRunning() {
  return useSyncExternalStore(
    (onChange) => {
      const observer = new MutationObserver(onChange);
      observer.observe(document.documentElement, { attributeFilter: ["data-tour-running"] });
      return () => observer.disconnect();
    },
    () => document.documentElement.hasAttribute("data-tour-running"),
    () => false,
  );
}

/** Radix panels: using the tour's note is not an interaction outside them. */
export function keepOpenForTour(event: { target: EventTarget | null; preventDefault: () => void }) {
  if (event.target instanceof Element && event.target.closest(".driver-popover"))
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
