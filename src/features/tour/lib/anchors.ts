/** Browser helpers for finding a tour step's control on screen. */

export const anchorSelector = (name: string) => `[data-tour~="${CSS.escape(name)}"]`;

function shown(element: HTMLElement) {
  if (!element.isConnected || element.closest("[hidden],[inert]")) return false;
  const box = element.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return false;
  return getComputedStyle(element).visibility !== "hidden";
}

/** The first visible control with this name; the sidebar and the phone bar can share one. */
export function findAnchor(name: string): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>(anchorSelector(name)))
    if (shown(element)) return element;
  return null;
}

const focusable =
  'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"],[contenteditable=""]';

/**
 * Moves keyboard focus to the spotlighted control. One that cannot take focus gets
 * `tabindex=-1` for the step; the returned function takes it away again.
 */
export function focusAnchor(element: HTMLElement): () => void {
  let added = false;
  if (!element.matches(focusable)) {
    element.setAttribute("tabindex", "-1");
    added = true;
  }
  element.focus({ preventScroll: true });
  return () => {
    if (added) element.removeAttribute("tabindex");
  };
}

/** Brings a control that is off screen to the middle of the view. */
export function revealAnchor(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  if (
    box.top < 0 ||
    box.bottom > window.innerHeight ||
    box.left < 0 ||
    box.right > window.innerWidth
  )
    element.scrollIntoView({ block: "center", inline: "nearest" });
}

export type AnchorRect = { x: number; y: number; width: number; height: number };

export function anchorRect(element: HTMLElement): AnchorRect {
  const box = element.getBoundingClientRect();
  return { x: box.left, y: box.top, width: box.width, height: box.height };
}

export const sameRect = (a: AnchorRect | null, b: AnchorRect | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    Math.round(a.x) === Math.round(b.x) &&
    Math.round(a.y) === Math.round(b.y) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height));
