import { createContext, useContext, useEffect, useState } from "react";
import { getWorkspaceBadges } from "@/features/workspace/server/workspace-badges.functions";
import { workspaceBadgesChanged } from "@/features/workspace/lib/badge-events";
import {
  useEventStream,
  useEventStreamConnected,
  useRealtimeRefresh,
} from "@/features/realtime/hooks/use-realtime";

type Badges = NonNullable<Awaited<ReturnType<typeof getWorkspaceBadges>>>;

/** The latest polled counts, for pages that show them (e.g. 動態's unread count). */
export const WorkspaceBadgesContext = createContext<Badges | null>(null);
export const useWorkspaceBadgeCounts = () => useContext(WorkspaceBadgesContext);

/**
 * Keep navigation counts fresh without invalidating the page or replaying transitions:
 * realtime events refresh them; every 15 s only while the event stream is down. A newer read
 * from the layout's loader (`initial`, e.g. a background reload) wins over counts polled for an
 * older one: polled counts are tied to the read they followed.
 */
export function useWorkspaceBadges(initial: Badges | null) {
  const [snapshot, setSnapshot] = useState<{ seed: Badges; badges: Badges } | null>(null);
  useEventStream(Boolean(initial));
  const live = useEventStreamConnected();
  useRealtimeRefresh(["notifications", "calendar"], () =>
    window.dispatchEvent(new Event(workspaceBadgesChanged)),
  );
  useEffect(() => {
    if (!initial) return;
    const seed = initial;
    let disposed = false;
    let loading = false;
    let queued = false;
    async function refresh() {
      if (disposed || document.hidden) return;
      if (loading) {
        queued = true;
        return;
      }
      loading = true;
      try {
        const badges = (await getWorkspaceBadges({ signal: AbortSignal.timeout(10_000) })) ?? {
          pending: 0,
          unread: 0,
          drafts: 0,
        };
        if (!disposed) setSnapshot({ seed, badges });
      } catch {
        // Retain the last known counts during an outage; the next refresh retries.
      } finally {
        loading = false;
        if (queued) {
          queued = false;
          void refresh();
        }
      }
    }
    const timer = live ? null : window.setInterval(refresh, 15_000);
    window.addEventListener(workspaceBadgesChanged, refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      if (timer !== null) window.clearInterval(timer);
      window.removeEventListener(workspaceBadgesChanged, refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [initial, live]);
  return snapshot?.seed === initial ? snapshot.badges : initial;
}
