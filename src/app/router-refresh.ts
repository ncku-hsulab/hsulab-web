import type { AnyRouter } from "@tanstack/react-router";

let current: AnyRouter | null = null;
let running: Promise<void> | null = null;
let again = false;

/** Remembers the browser's router so writes can refresh what it has loaded. */
export function trackRouter(router: AnyRouter) {
  if (typeof window !== "undefined") current = router;
}

/**
 * Reloads the current page's loader data after a write, so a page opened next (another
 * section, or Back) shows what the server now holds. Concurrent writes share one reload plus
 * at most one more for writes that land during it.
 */
export async function refreshAfterWrite(): Promise<void> {
  const router = current;
  if (!router) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await router.invalidate();
      } while (again);
    } catch {
      // A failed reload leaves the page as it was; the next navigation loads fresh data.
    } finally {
      running = null;
    }
  })();
  return running;
}
