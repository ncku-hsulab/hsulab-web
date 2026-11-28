import { useEffect } from "react";
import {
  beforeSendName,
  filterPayload,
  isUntrackedPath,
  type TrackerPayload,
} from "@/features/analytics/lib/tracker";
import { consentChangeEvent, consentedVisitorId } from "@/features/analytics/lib/consent";

/**
 * Registers the tracker's `data-before-send` hook: views of private paths reached by
 * client navigation are dropped in the browser (private documents never load the tracker),
 * and the consented visitor id is attached to every payload. With consent the session is
 * also linked to that id once per document, through Umami's identify call.
 */
export function AnalyticsFilter() {
  useEffect(() => {
    const target = window as unknown as Record<string, unknown>;
    target[beforeSendName] = (type: string, payload: TrackerPayload) =>
      filterPayload(type, payload, consentedVisitorId());

    let identified = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const identify = () => {
      const id = consentedVisitorId();
      if (identified || !id || isUntrackedPath(location.pathname)) return;
      // The deferred tracker may still be loading; look again for a few seconds.
      if (typeof window.umami?.identify !== "function") {
        if (attempts++ < 20) timer = setTimeout(identify, 500);
        return;
      }
      identified = true;
      void window.umami.identify(id).catch(() => undefined);
    };
    identify();
    window.addEventListener(consentChangeEvent, identify);
    return () => {
      delete target[beforeSendName];
      if (timer) clearTimeout(timer);
      window.removeEventListener(consentChangeEvent, identify);
    };
  }, []);
  return null;
}
