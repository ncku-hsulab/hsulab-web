import { useLayoutEffect, type RefObject } from "react";
import { SCROLL_ROOT_ID } from "@ncku-hsulab/ui/lib/scroll-root";

/**
 * The calendar is an app screen, not a page that scrolls: it fills what the shell's content
 * area (#app-scroll) shows below the page header, and its time grid scrolls inside. `layout`
 * re-measures when the element appears or moves (a different screen of the same page).
 */
export function useFillContent(ref: RefObject<HTMLElement | null>, layout: unknown = null) {
  useLayoutEffect(() => {
    const element = ref.current;
    const root = document.getElementById(SCROLL_ROOT_ID);
    if (!element || !root) return;
    const main = element.closest("main");
    const fit = () => {
      const top =
        element.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
      const bottom = main ? Number.parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      element.style.height = `${Math.max(root.clientHeight - top - bottom, 320)}px`;
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    return () => observer.disconnect();
  }, [ref, layout]);
}
