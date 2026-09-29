import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";

/** How long the logo has to be held to open the brand assets page. */
const HOLD_MS = 650;

/**
 * The logo link. A click goes to `href` as usual; pressing and holding it opens the brand
 * assets page (`holdHref`) instead, with a meter filling while held. The page is also linked
 * from every footer, so keyboard and screen reader users are not left out.
 */
export function BrandLink({
  href,
  holdHref,
  label,
  title,
  className,
  children,
}: {
  href: string;
  holdHref: string;
  label: string;
  /** Hover hint that a hold does something. */
  title?: string;
  className: string;
  children: ReactNode;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  const router = useRouter();

  useEffect(() => {
    const anchor = link.current;
    if (!anchor) return;
    const events = new AbortController();
    const { signal } = events;
    let timer: number | undefined;
    // Armed once held long enough; the page opens on release, so the click that follows
    // the release lands on this link (and is cancelled), not on the next page.
    let armed = false;
    const reset = () => {
      clearTimeout(timer);
      anchor.removeAttribute("data-holding");
    };
    anchor.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0) return;
        armed = false;
        anchor.setAttribute("data-holding", "");
        timer = window.setTimeout(() => {
          armed = true;
          navigator.vibrate?.(12);
        }, HOLD_MS);
      },
      { signal },
    );
    anchor.addEventListener(
      "pointerup",
      () => {
        reset();
        if (armed) void router.navigate({ href: holdHref });
      },
      { signal },
    );
    // Sliding off or the browser taking over (a scroll) calls it off.
    for (const type of ["pointerleave", "pointercancel"] as const) {
      anchor.addEventListener(
        type,
        () => {
          reset();
          armed = false;
        },
        { signal },
      );
    }
    // Listeners on the link itself run before the page's own click handling (the homepage's
    // in-page glide, the router's link interception), so the click after a hold goes nowhere.
    anchor.addEventListener(
      "click",
      (event) => {
        if (!armed) return;
        armed = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      { signal },
    );
    // A long touch would otherwise open the browser's link menu.
    anchor.addEventListener(
      "contextmenu",
      (event) => {
        if (anchor.hasAttribute("data-holding") || armed) event.preventDefault();
      },
      { signal },
    );
    return () => {
      reset();
      events.abort();
    };
  }, [holdHref, router]);

  return (
    <a
      ref={link}
      className={`${className} brand-hold`}
      href={href}
      aria-label={label}
      title={title}
      style={{ "--hold-duration": `${HOLD_MS}ms` } as CSSProperties}
    >
      {children}
      <span className="brand-hold__meter" aria-hidden="true" />
    </a>
  );
}
