import { useEffect, useState } from "react";
import { visibleArea, type VisibleArea } from "@/lib/visible-area";

/** A hidden fixed element: its box is exactly the area `position: fixed` resolves against. */
function fixedAreaProbe() {
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  return probe;
}

/**
 * Fixed dialogs stay inside the visible area when a software keyboard or zoom changes it.
 * Returns CSS variables (`--dialog-viewport-top|height|bottom`) in fixed-position pixels.
 */
export function useVisualViewport(open: boolean) {
  const [viewport, setViewport] = useState<VisibleArea | null>(null);
  useEffect(() => {
    if (!open) return;
    const visible = window.visualViewport;
    const probe = fixedAreaProbe();
    let frame = 0;
    const read = () => {
      const layout = probe.getBoundingClientRect().height || window.innerHeight;
      const next = visibleArea(
        layout,
        visible?.offsetTop ?? 0,
        visible?.height ?? window.innerHeight,
      );
      setViewport((current) =>
        current &&
        current.top === next.top &&
        current.height === next.height &&
        current.bottom === next.bottom
          ? current
          : next,
      );
    };
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    read();
    visible?.addEventListener("resize", update);
    visible?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      probe.remove();
      visible?.removeEventListener("resize", update);
      visible?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [open]);
  return viewport
    ? {
        "--dialog-viewport-top": `${viewport.top}px`,
        "--dialog-viewport-height": `${viewport.height}px`,
        "--dialog-viewport-bottom": `${viewport.bottom}px`,
      }
    : undefined;
}
