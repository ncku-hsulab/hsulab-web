/** The part of the fixed-position area a visitor can see, in CSS pixels from its top. */
export type VisibleArea = { top: number; height: number; bottom: number };

/**
 * Where the visual viewport (what is on screen above a software keyboard) sits inside the
 * area fixed elements are laid out in. `layoutHeight` is that area's own height, measured
 * from a fixed element rather than `window.innerHeight`, which some iOS versions shrink
 * with the keyboard while fixed elements still reach behind it.
 */
export function visibleArea(layoutHeight: number, offsetTop: number, height: number): VisibleArea {
  const layout = Math.max(0, Math.round(layoutHeight));
  // A visual viewport as tall as the layout cannot be offset: iOS sometimes leaves a stale
  // offsetTop after the keyboard closes.
  const full = height >= layout - 1;
  const top = full ? 0 : Math.min(Math.max(0, Math.round(offsetTop)), layout);
  const visible = Math.min(Math.max(0, Math.round(height)), layout - top);
  return { top, height: visible, bottom: layout - top - visible };
}
