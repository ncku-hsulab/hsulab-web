import { useRouterState } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useStartTour, useTourRunningState } from "@/features/tour/components/tour-provider";
import type { TourId } from "@/features/tour/lib/model";
import {
  cardSnooze,
  idleDelay,
  isIdle,
  shouldAutoOpen,
  showCard,
  type ScreenActivity,
} from "@/features/getting-started/lib/plan";
import { useSetupState, type SetupState } from "@/features/getting-started/hooks/use-setup-state";
import { GettingStartedScreen, SCREEN_ATTRIBUTE } from "./getting-started-screen";

type GettingStartedValue = {
  setup: SetupState;
  open: () => void;
  /** The home card: shown, and its ✕ (hidden on this device for seven days). */
  cardVisible: boolean;
  hideCard: () => void;
};

const GettingStartedContext = createContext<GettingStartedValue | null>(null);

export const useGettingStarted = () => useContext(GettingStartedContext);

const overlaySelector = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  "[data-radix-popper-content-wrapper]",
]
  .map((selector) => `${selector}:not([${SCREEN_ATTRIBUTE}] *):not([${SCREEN_ATTRIBUTE}])`)
  .join(",");

/** Another dialog, sheet, menu, popover or ceremony is on screen. */
const overlayOpen = () => document.querySelector(overlaySelector) !== null;

function editing() {
  const active = document.activeElement;
  return (
    active instanceof HTMLElement &&
    (active.isContentEditable || active.matches("input, textarea, select"))
  );
}

/** A sign-in hop (returnTo, a sign-in popup) is being continued. */
function resuming() {
  const params = new URLSearchParams(window.location.search);
  return params.has("returnTo") || params.has("popup") || Boolean(window.opener);
}

/**
 * 開始使用 for the workspace: opens by itself once per device and account (after 1.2 s of
 * nothing else going on), then only from the home card or the account menu.
 */
export function GettingStartedProvider({
  userId,
  focusMode,
  children,
}: {
  userId: string | null;
  focusMode: boolean;
  children: ReactNode;
}) {
  const setup = useSetupState(userId);
  const touring = useTourRunningState();
  const startTour = useStartTour();
  const navigating = useRouterState({ select: (state) => state.isLoading });
  const [screen, setScreen] = useState<{ open: boolean; auto: boolean }>({
    open: false,
    auto: false,
  });
  const [now, setNow] = useState(0);
  const { ready, items, memory, remember, refreshFacts } = setup;

  const activity = useRef<Omit<ScreenActivity, "overlay" | "editing" | "resuming">>({
    focusMode,
    touring,
    navigating,
  });
  useEffect(() => {
    activity.current = { focusMode, touring, navigating };
  }, [focusMode, touring, navigating]);

  // Opens by itself once nothing else has held attention for 1.2 s.
  const due = ready && !screen.open && shouldAutoOpen({ signedIn: Boolean(userId), memory, items });
  useEffect(() => {
    if (!due) return;
    let idleSince: number | null = null;
    const timer = window.setInterval(() => {
      const idle = isIdle({
        ...activity.current,
        overlay: overlayOpen(),
        editing: editing(),
        resuming: resuming(),
      });
      const at = performance.now();
      if (!idle) idleSince = null;
      else if (idleSince === null) idleSince = at;
      else if (at - idleSince >= idleDelay) {
        window.clearInterval(timer);
        remember({ shown: true });
        setScreen({ open: true, auto: true });
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [due, remember]);

  // Opened by itself and not touched yet: it gives way to any other dialog, sheet or tour,
  // and does not count as shown.
  const touched = useRef(false);
  useEffect(() => {
    if (!screen.open || !screen.auto) return;
    touched.current = false;
    const timer = window.setInterval(() => {
      if (touched.current) return window.clearInterval(timer);
      if (overlayOpen() || activity.current.touring) {
        window.clearInterval(timer);
        remember({ shown: false });
        setScreen({ open: false, auto: false });
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [screen.open, screen.auto, remember]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the card's clock starts after hydration
    setNow(Date.now());
  }, [memory.cardHiddenUntil]);

  const open = useCallback(() => {
    remember({ shown: true });
    void refreshFacts();
    setScreen({ open: true, auto: false });
  }, [remember, refreshFacts]);
  const close = useCallback(() => setScreen({ open: false, auto: false }), []);
  const takeTour = useCallback(
    (id: TourId) => {
      close();
      // After the screen has let go of focus and the page underneath is back.
      window.setTimeout(() => startTour(id), 200);
    },
    [close, startTour],
  );
  const hideCard = useCallback(() => {
    const until = Date.now() + cardSnooze;
    setNow(Date.now());
    remember({ cardHiddenUntil: until });
  }, [remember]);

  const cardVisible = ready && !screen.open && showCard({ memory, items, now, touring });

  return (
    <GettingStartedContext.Provider value={{ setup, open, cardVisible, hideCard }}>
      {children}
      {ready && userId && (
        <GettingStartedScreen
          setup={setup}
          memberId={userId}
          open={screen.open}
          onClose={close}
          onTour={takeTour}
          onTouched={() => (touched.current = true)}
        />
      )}
    </GettingStartedContext.Provider>
  );
}
