/**
 * Adapted from Great UI CurtainPageTransition by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/curtain-page-transition.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * Retains the two 50.5% panels and enter / swap / exit sequence, using CSS instead of Motion.
 */
import { useEffect, useRef } from "react";
import "@/app/styles/route-transition.css";

/** Mount once beside Outlet. Increment trigger for an approved public navigation.
 * Main owns link eligibility/routing; onViewSwap performs that navigation.
 * No click interception here: modified clicks, auth, downloads and hash links stay with main.
 */
export function RouteTransition({
  trigger,
  onViewSwap,
}: {
  trigger: number;
  onViewSwap: () => void | Promise<unknown>;
}) {
  const curtain = useRef<HTMLDivElement>(null);
  const swap = useRef(onViewSwap);
  const lastCommitted = useRef(0);
  useEffect(() => {
    swap.current = onViewSwap;
  }, [onViewSwap]);
  useEffect(() => {
    if (trigger <= 0) return;
    const node = curtain.current;
    if (!node) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let swapped = false;
    let canceled = false;
    let finish = 0;
    const hide = () => {
      node.hidden = true;
    };
    const reveal = () => {
      if (canceled) return;
      node.dataset.phase = "exiting";
      finish = window.setTimeout(hide, media.matches ? 0 : 300);
    };
    const commit = () => {
      if (swapped || lastCommitted.current === trigger) return;
      swapped = true;
      lastCommitted.current = trigger;
      try {
        // Stay covered until the route settles, with a separate bounded fail-open deadline.
        void Promise.resolve(swap.current()).then(reveal, reveal);
      } catch {
        reveal();
      }
    };
    node.hidden = media.matches;
    node.dataset.phase = "entering";
    const cover = window.setTimeout(commit, media.matches ? 0 : 280);
    const safety = window.setTimeout(hide, 5000);
    const reduce = () => {
      if (media.matches) {
        hide();
        commit();
      }
    };
    media.addEventListener("change", reduce);
    return () => {
      canceled = true;
      clearTimeout(cover);
      clearTimeout(safety);
      clearTimeout(finish);
      media.removeEventListener("change", reduce);
      hide();
    };
  }, [trigger]);

  return (
    <div key={trigger} ref={curtain} className="route-curtain" hidden aria-hidden="true">
      <div className="route-curtain__panel route-curtain__panel--first" />
      <div className="route-curtain__panel route-curtain__panel--second" />
    </div>
  );
}
