import { useCallback, useEffect, useMemo, useState } from "react";
import { useDeviceSetup } from "@/features/device-setup/hooks/use-device-setup";
import { getSetupFactsFn } from "@/features/getting-started/server/getting-started.functions";
import {
  emptyMemory,
  progress,
  readMemory,
  setupItems,
  writeMemory,
  type SetupFacts,
  type SetupMemory,
} from "@/features/getting-started/lib/plan";

function storage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Everything 開始使用 knows: this device (useDeviceSetup), the account's facts from the
 * server, and this device's memory for this account. `ready` once all three are read.
 */
export function useSetupState(userId: string | null) {
  const device = useDeviceSetup({ enabled: Boolean(userId) });
  const [facts, setFacts] = useState<SetupFacts | null>(null);
  const [memory, setMemory] = useState<SetupMemory | null>(null);

  const refreshFacts = useCallback(async () => {
    try {
      const next = await getSetupFactsFn();
      setFacts(next ?? { photo: false, bio: false, calendar: false });
    } catch {
      // Unknown facts read as not done; the rows still work.
      setFacts((current) => current ?? { photo: false, bio: false, calendar: false });
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    // oxlint-disable-next-line react/set-state-in-effect -- storage is read after hydration
    setMemory(readMemory(storage(), userId));
    void refreshFacts();
    // Back from another tab or app (a calendar subscribed, a photo uploaded elsewhere).
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshFacts();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [userId, refreshFacts]);

  const remember = useCallback(
    (change: Partial<SetupMemory>) => {
      if (!userId) return;
      setMemory((current) => {
        const next = { ...(current ?? readMemory(storage(), userId)), ...change };
        writeMemory(storage(), userId, next);
        return next;
      });
    },
    [userId],
  );

  const items = useMemo(() => {
    if (!device.ready || !device.context || !facts || !memory) return null;
    return setupItems({
      inApp: device.context.inApp !== null,
      install: device.install ?? "unavailable",
      push: device.notify ?? "unavailable",
      memory,
      facts,
    });
  }, [device.ready, device.context, device.install, device.notify, facts, memory]);

  return {
    ready: items !== null,
    items: items ?? [],
    progress: progress(items ?? []),
    memory: memory ?? emptyMemory,
    remember,
    refreshFacts,
    device,
  };
}

export type SetupState = ReturnType<typeof useSetupState>;
