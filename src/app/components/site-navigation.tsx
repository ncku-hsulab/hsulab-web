import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { RouteTransition } from "./route-transition";

/** Server-rendered article/home links use the same router as React links. */
export function SiteNavigation() {
  const router = useRouter();
  const destination = useRef("");
  const [trigger, setTrigger] = useState(0);
  useEffect(() => {
    const navigate = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      if (
        !anchor ||
        anchor.target ||
        anchor.hasAttribute("download") ||
        anchor.closest('[contenteditable="true"]') ||
        anchor.rel.includes("external")
      )
        return;
      const url = new URL(anchor.href);
      if (
        url.origin !== location.origin ||
        !/^\/(?:(?:zh|en)(?:$|\/(?:$|research(?:\/|$)|publications(?:\/|$)|news(?:\/|$)|blogs(?:\/|$)|members(?:\/|$)|brand(?:\/|$)|pages\/|search(?:\/|$)))|workspace(?:\/|$))/.test(
          url.pathname,
        )
      )
        return;
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
      const toWorkspace = /^\/workspace(?:\/|$)/.test(url.pathname);
      const inWorkspace = /^\/workspace(?:\/|$)/.test(location.pathname);
      // Public pages and the workspace ship different global stylesheets, and React keeps
      // stylesheet links once inserted; crossing between them is a full document load.
      if (toWorkspace !== inWorkspace) return;
      event.preventDefault();
      const href = url.pathname + url.search + url.hash;
      // Filters and tabs change only the query on the same page: no curtain, keep scroll.
      if (url.pathname === location.pathname) {
        void router.navigate({ href, resetScroll: false });
        return;
      }
      if (toWorkspace) {
        void router.navigate({ href });
      } else {
        destination.current = href;
        setTrigger((value) => value + 1);
      }
    };
    document.addEventListener("click", navigate);
    return () => document.removeEventListener("click", navigate);
  }, [router]);
  return (
    <RouteTransition
      trigger={trigger}
      onViewSwap={() => router.navigate({ href: destination.current })}
    />
  );
}
