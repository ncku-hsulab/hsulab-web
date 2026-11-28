import { useEffect } from "react";
import { classifyLink, trackLink } from "@/features/analytics/lib/events";
import { isUntrackedPath } from "@/features/analytics/lib/tracker";

/**
 * One delegated listener for every link on public pages: outbound links, downloads, e-mail
 * and phone links, booking entries and opened publications, members and posts become Umami
 * events. It only observes (capture phase, passive) and never changes where a click goes,
 * so the router's own link handling and dialogs keep working.
 */
export function LinkTracking() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // Primary clicks and middle clicks (a new tab); other buttons open menus.
      if (event.type === "auxclick" && event.button !== 1) return;
      if (event.type === "click" && event.button !== 0) return;
      if (isUntrackedPath(location.pathname)) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.closest('[contenteditable="true"]'))
        return;
      const link = classifyLink(anchor.href, location.href, {
        download: anchor.hasAttribute("download"),
      });
      if (link) trackLink(link);
    };
    const options = { capture: true, passive: true } as const;
    document.addEventListener("click", onClick, options);
    document.addEventListener("auxclick", onClick, options);
    return () => {
      document.removeEventListener("click", onClick, options);
      document.removeEventListener("auxclick", onClick, options);
    };
  }, []);
  return null;
}
