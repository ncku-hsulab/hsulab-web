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

/**
 * The box a control must be inside to be seen: the signed-in shell's content scroller
 * (`#app-scroll`, between the top bar and the tab bar) when the control is in it, else the
 * window (the sidebar, a sheet, the tab bar).
 */
function viewFor(element: HTMLElement) {
  const scroller = element.closest<HTMLElement>("#app-scroll");
  if (scroller) {
    const box = scroller.getBoundingClientRect();
    // Sticky bars pin at --sticky-top inside it (the desktop compact title).
    const raw = getComputedStyle(scroller).getPropertyValue("--sticky-top").trim();
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const sticky = (Number.parseFloat(raw) || 0) * (raw.endsWith("rem") ? rem : 1);
    return {
      top: box.top + sticky,
      bottom: box.bottom,
      left: box.left,
      right: box.right,
    };
  }
  return { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
}

/** Brings a control that is off screen to the middle of its scroller's view. */
export function revealAnchor(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  const view = viewFor(element);
  if (
    box.top < view.top ||
    box.bottom > view.bottom ||
    box.left < view.left ||
    box.right > view.right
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
