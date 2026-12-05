import { useEffect, useRef, useSyncExternalStore } from "react";
import { eventStream } from "@/features/realtime/lib/event-stream";
import type { EventKind } from "@/features/realtime/lib/kinds";

/** Opens the tab's stream while the signed-in workspace is mounted. Mount once. */
export function useEventStream(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    eventStream.start();
    return () => eventStream.stop();
  }, [enabled]);
}

/** Whether the stream is up; while it is down, pages fall back to polling. */
export function useEventStreamConnected(): boolean {
  return useSyncExternalStore(
    (onChange) => eventStream.onStatus(() => onChange()),
    () => eventStream.connected,
    () => false,
  );
}

/**
 * Calls `refresh` once (after `delayMs`, coalescing bursts) when any of `kinds` arrives, on a
 * `resync`, and after a reconnect that may have missed something.
 */
export function useRealtimeRefresh(
  kinds: readonly EventKind[],
  refresh: () => void,
  delayMs = 250,
): void {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  const key = kinds.join(",");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        latest.current();
      }, delayMs);
    };
    const offs = [
      ...key.split(",").map((kind) => eventStream.subscribe(kind as EventKind, soon)),
      eventStream.subscribe("resync", soon),
      eventStream.onStatus((connected, reconnected) => {
        if (connected && reconnected) soon();
      }),
    ];
    return () => {
      if (timer !== null) clearTimeout(timer);
      for (const off of offs) off();
    };
  }, [key, delayMs]);
}
