import { gsap } from "gsap";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { SplitText } from "gsap/SplitText";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { PixelSwipeText } from "./pixel-swipe-text";
import "@/app/styles/status-screen.css";
import { Logo } from "@/features/brand/components/logo";

gsap.registerPlugin(SplitText, ScrambleTextPlugin);

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type StatusAction = {
  label: string;
  href?: string;
  onClick?: () => void;
  primary?: boolean;
  /** Opens outside this window (the public site from the installed workspace). */
  external?: boolean;
};

/** Full-viewport status page in the public homepage language (dark, display type, lime). */
export function StatusScreen({
  code,
  title,
  description,
  detail,
  actions,
  children,
  home = { href: "/", label: "HsuLab，回到首頁" },
}: {
  /** Where the logo leads: the home page, or the workspace for its own pages. */
  home?: { href: string; label: string };
  code: string;
  title: string;
  description: ReactNode;
  /** Short technical line (mono) such as the path or reference. */
  detail?: string;
  actions: StatusAction[];
  children?: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);

  useIsomorphicLayoutEffect(() => {
    const scope = root.current;
    if (!scope) return;
    const context = gsap.context(() => {
      const motion = gsap.matchMedia();
      motion.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.set(".status-screen__title, .status-screen__reveal", { autoAlpha: 0 });
        let split: SplitText | null = null;
        let cancelled = false;
        void document.fonts.ready.then(() => {
          if (cancelled) return;
          split = SplitText.create(".status-screen__title", { type: "chars", mask: "chars" });
          const timeline = gsap.timeline({ defaults: { ease: "expo.out" } });
          timeline
            .set(".status-screen__title", { autoAlpha: 1 })
            .from(split.chars, { yPercent: 110, duration: 1, stagger: 0.035 }, 0.35)
            .to(
              ".status-screen__reveal",
              { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.08, startAt: { y: 16 } },
              0.6,
            );
          const detailLine = scope.querySelector<HTMLElement>(".status-screen__detail");
          if (detailLine?.dataset.text)
            timeline.to(
              detailLine,
              {
                duration: 1.2,
                scrambleText: {
                  text: detailLine.dataset.text,
                  chars: "01/_-#",
                  speed: 0.6,
                  revealDelay: 0.2,
                },
              },
              0.75,
            );
        });
        return () => {
          cancelled = true;
          split?.revert();
        };
      });
    }, scope);
    return () => context.revert();
  }, []);

  return (
    <main className="status-screen" ref={root} aria-labelledby="status-screen-title">
      <div className="status-screen__glow" aria-hidden="true" />
      <div className="status-screen__orb" aria-hidden="true" />
      <header className="status-screen__top">
        <a className="status-screen__brand" href={home.href} aria-label={home.label}>
          <Logo tone="dark" wordmark animate />
        </a>
      </header>
      <div className="status-screen__body">
        <p className="status-screen__code" aria-hidden="true">
          <PixelSwipeText wipeColor="#d1fa55" delay={120} className="status-screen__swipe">
            {code}
            <b>.</b>
          </PixelSwipeText>
        </p>
        <h1 id="status-screen-title" className="status-screen__title">
          {title}
        </h1>
        <div className="status-screen__lede status-screen__reveal">{description}</div>
        {children && <div className="status-screen__extra status-screen__reveal">{children}</div>}
        <nav className="status-screen__actions status-screen__reveal" aria-label="接下來可以">
          {actions.map((action) =>
            action.href ? (
              <a
                key={action.label}
                href={action.href}
                className={action.primary ? "is-primary" : undefined}
                {...(action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {action.label}
                <span aria-hidden="true">{action.primary ? "↗" : "→"}</span>
              </a>
            ) : (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={action.primary ? "is-primary" : undefined}
              >
                {action.label}
                <span aria-hidden="true">↻</span>
              </button>
            ),
          )}
        </nav>
      </div>
      {detail && (
        <p className="status-screen__foot">
          <span className="status-screen__detail" data-text={detail}>
            {detail}
          </span>
        </p>
      )}
    </main>
  );
}
