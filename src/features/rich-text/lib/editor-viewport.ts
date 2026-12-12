import { SCROLL_ROOT_ID } from "@ncku-hsulab/ui/lib/scroll-root";

export function editorScrollRoot() {
  return document.getElementById(SCROLL_ROOT_ID);
}

/** Visible editing area, in the same coordinates as ProseMirror's coordsAtPos. */
export function editingArea(dock: HTMLElement | null) {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const left = viewport?.offsetLeft ?? 0;
  const root = editorScrollRoot();
  const frame = root?.getBoundingClientRect();
  const header = root?.querySelector("[data-editor-header]")?.getBoundingClientRect();
  const tools = dock?.querySelector('[role="toolbar"]')?.getBoundingClientRect();
  return {
    top: Math.max(top, frame?.top ?? 0, header?.bottom ?? 0),
    bottom: Math.min(
      top + (viewport?.height ?? window.innerHeight),
      frame?.bottom ?? Infinity,
      tools?.top ?? Infinity,
    ),
    left: Math.max(left, frame?.left ?? 0),
    right: Math.min(left + (viewport?.width ?? window.innerWidth), frame?.right ?? Infinity),
  };
}

type Area = { top: number; bottom: number; left: number; right: number };

export function slashPosition(
  caret: Pick<Area, "top" | "bottom" | "left">,
  area: Area,
  layoutHeight: number,
) {
  const above = caret.top - area.top - 16;
  const below = area.bottom - caret.bottom - 16;
  if (caret.top >= area.bottom || caret.bottom <= area.top || Math.max(above, below) < 44)
    return null;
  const width = Math.min(288, area.right - area.left - 16);
  if (width <= 0) return null;
  const down = below >= 320 || below >= above;
  return {
    width,
    left: Math.max(area.left + 8, Math.min(caret.left, area.right - width - 8)),
    maxHeight: Math.min(320, down ? below : above),
    ...(down ? { top: caret.bottom + 8 } : { bottom: layoutHeight - caret.top + 8 }),
  };
}

/** Also follow nested sheet scrolling and column changes when the settings panel opens. */
export function trackEditorViewport(element: HTMLElement, update: () => void) {
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      if (element.isConnected) update();
    });
  };
  const visual = window.visualViewport;
  const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
  observer?.observe(element);
  document.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", schedule);
  visual?.addEventListener("resize", schedule);
  visual?.addEventListener("scroll", schedule);
  update();
  return () => {
    if (frame) window.cancelAnimationFrame(frame);
    observer?.disconnect();
    document.removeEventListener("scroll", schedule, true);
    window.removeEventListener("resize", schedule);
    visual?.removeEventListener("resize", schedule);
    visual?.removeEventListener("scroll", schedule);
  };
}
