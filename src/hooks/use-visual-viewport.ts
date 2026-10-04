import { useEffect, useState } from "react";

/** Fixed dialogs stay inside the visible area when a software keyboard or zoom changes it. */
export function useVisualViewport(open: boolean) {
  const [viewport, setViewport] = useState<{ top: number; height: number; bottom: number } | null>(
    null,
  );
  useEffect(() => {
    if (!open) return;
    const visible = window.visualViewport;
    const update = () => {
      const top = visible?.offsetTop ?? 0;
      const height = visible?.height ?? window.innerHeight;
      setViewport({ top, height, bottom: Math.max(0, window.innerHeight - top - height) });
    };
    update();
    visible?.addEventListener("resize", update);
    visible?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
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
