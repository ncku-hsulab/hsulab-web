import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";
import { readDepths, track, type AnalyticsEvents } from "@/features/analytics/lib/events";

/**
 * Wraps an article or publication body and reports how far it was read: invisible
 * sentinels at 25, 50, 75 and 100 % of the body send one `read` event each per page view
 * when they enter the viewport. IntersectionObserver only — no scroll listeners.
 */
export function ReadDepth({
  type,
  children,
}: {
  type: AnalyticsEvents["read"]["type"];
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pathname = useLocation({ select: (location) => location.pathname });
  useEffect(() => {
    const sentinels = root.current?.querySelectorAll<HTMLElement>("[data-read-depth]");
    if (!sentinels?.length || typeof IntersectionObserver === "undefined") return;
    const sent = new Set<number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const mark = entry.target.getAttribute("data-read-depth");
        const depth = readDepths.find((value) => String(value) === mark);
        if (depth === undefined || sent.has(depth)) continue;
        sent.add(depth);
        track("read", { depth, type });
      }
    });
    sentinels.forEach((sentinel) => observer.observe(sentinel));
    return () => observer.disconnect();
    // A new page in the same component starts its own count.
  }, [pathname, type]);
  return (
    <div ref={root} className="read-depth" style={{ position: "relative" }}>
      {children}
      {readDepths.map((depth) => (
        <span
          key={depth}
          aria-hidden
          data-read-depth={depth}
          style={{
            position: "absolute",
            left: 0,
            top: `calc(${depth}% - 1px)`,
            width: 1,
            height: 1,
            pointerEvents: "none",
          }}
        />
      ))}
    </div>
  );
}
