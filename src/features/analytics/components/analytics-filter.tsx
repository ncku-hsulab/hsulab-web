import { useEffect } from "react";
import { beforeSendName, isUntrackedPath } from "@/features/analytics/lib/tracker";

type Payload = { url?: unknown; referrer?: unknown } | null | undefined;

/**
 * Registers the tracker's `data-before-send` hook: views of private paths reached by
 * client navigation are dropped in the browser. The document's first view never needs it,
 * because private documents do not load the tracker at all.
 */
export function AnalyticsFilter() {
  useEffect(() => {
    const target = window as unknown as Record<string, unknown>;
    target[beforeSendName] = (_type: string, payload: Payload) => {
      if (!payload || (typeof payload.url === "string" && isUntrackedPath(payload.url)))
        return null;
      // A view reached from a private page keeps no trace of where it came from.
      if (typeof payload.referrer === "string" && payload.referrer.startsWith("/"))
        if (isUntrackedPath(payload.referrer)) return { ...payload, referrer: "" };
      return payload;
    };
    return () => {
      delete target[beforeSendName];
    };
  }, []);
  return null;
}
