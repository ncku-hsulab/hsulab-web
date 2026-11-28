import { useSyncExternalStore } from "react";
import { beforeSendName } from "@/features/analytics/lib/tracker";
import { cookieSettingsEvent } from "@/features/analytics/lib/consent";

const noop = () => () => undefined;
// The tracker tag is rendered with the document, so it does not change after load.
const tracked = () =>
  document.querySelector(`script[data-before-send="${beforeSendName}"]`) !== null;

/**
 * The footer link that reopens the notice. The choice exists only where the analytics
 * tracker runs, so it appears after hydration on tracked pages and never on the server.
 */
export function CookieSettingsButton({ label, className }: { label: string; className?: string }) {
  const visible = useSyncExternalStore(noop, tracked, () => false);
  if (!visible) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={(event) => {
        // Safari does not focus clicked buttons; focus returns here when the notice closes.
        event.currentTarget.focus();
        window.dispatchEvent(new Event(cookieSettingsEvent));
      }}
    >
      {label}
    </button>
  );
}
