import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useDeviceSetup, type DeviceSetup } from "@/features/device-setup/hooks/use-device-setup";
import { showSetupScreen, type SetupStep } from "@/features/device-setup/lib/device-setup";
import { DeviceSetupScreen } from "./device-setup-screen";
import { InAppBrowserSheet } from "./in-app-browser-sheet";

type DeviceSetupValue = {
  setup: DeviceSetup;
  /** Reopens 設定這台裝置, at a step or at the first one still open. */
  open: (step?: SetupStep) => void;
  /** The screen opened on its own after signing in: the home card waits behind it. */
  firstRun: boolean;
};

const DeviceSetupContext = createContext<DeviceSetupValue | null>(null);

export const useDeviceSetupContext = () => useContext(DeviceSetupContext);

/**
 * The workspace's 設定這台裝置: the full screen once per device after signing in, reopened from
 * the home card; in a social app's built-in browser, a sheet to open the page in Safari or
 * Chrome instead (the page stays usable underneath).
 */
export function DeviceSetupProvider({
  enabled,
  onScreenChange,
  children,
}: {
  enabled: boolean;
  /** Other suggestions (the tour offer) wait while the screen is open. */
  onScreenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const setup = useDeviceSetup({ enabled });
  const [screen, setScreen] = useState<{ open: boolean; step?: SetupStep; auto?: boolean }>({
    open: false,
  });
  const { ready, memory, pending, context, remember } = setup;

  useEffect(() => {
    if (!ready || !memory || !context) return;
    if (!showSetupScreen({ memory, pending, inApp: context.inApp !== null })) return;
    // Once per device: remembered as soon as it appears, not when it is finished.
    remember({ shown: true });
    // oxlint-disable-next-line react/set-state-in-effect -- opens once the device is known
    setScreen({ open: true, auto: true });
  }, [ready, memory, pending, context, remember]);

  useEffect(() => onScreenChange?.(screen.open), [screen.open, onScreenChange]);

  const open = useCallback((step?: SetupStep) => setScreen({ open: true, step }), []);
  const close = useCallback(() => setScreen((current) => ({ ...current, open: false })), []);

  return (
    <DeviceSetupContext.Provider
      value={{ setup, open, firstRun: screen.open && Boolean(screen.auto) }}
    >
      {children}
      {ready && (
        <DeviceSetupScreen
          setup={setup}
          open={screen.open}
          initialStep={screen.step}
          onClose={close}
        />
      )}
      {context?.inApp && <InAppBrowserSheet context={context} />}
    </DeviceSetupContext.Provider>
  );
}
