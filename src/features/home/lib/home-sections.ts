/** Keep hash entries in the router's history so back/forward restore their own scroll positions. */
export function bindHomeSections(
  root: HTMLElement,
  navigate: (options: { href: string; hashScrollIntoView: ScrollIntoViewOptions }) => void,
) {
  const document = root.ownerDocument;
  const view = document.defaultView!;
  const { location } = view;
  const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
  const jump = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link =
      event.target instanceof view.Element
        ? event.target.closest<HTMLAnchorElement>('a[href^="#"]')
        : null;
    if (!link?.hash) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target || !root.contains(target)) return;
    event.preventDefault();
    const options: ScrollIntoViewOptions = { behavior: motion.matches ? "instant" : "smooth" };
    target.focus({ preventScroll: true });
    if (location.hash === link.hash) target.scrollIntoView(options);
    else
      navigate({
        href: location.pathname + location.search + link.hash,
        hashScrollIntoView: options,
      });
  };
  root.addEventListener("click", jump);
  const path = location.pathname;
  const restoreFocus = () => {
    if (location.pathname !== path) return;
    const target = document.getElementById(location.hash.slice(1) || "top");
    if (target && root.contains(target)) target.focus({ preventScroll: true });
  };
  view.addEventListener("popstate", restoreFocus);
  return () => {
    root.removeEventListener("click", jump);
    view.removeEventListener("popstate", restoreFocus);
  };
}
