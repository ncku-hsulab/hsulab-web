import { useId, useState, type ReactNode } from "react";
import { PixelSwipeText } from "./pixel-swipe-text";
import "@/app/styles/status-screen.css";
import { Logo } from "@/features/brand/components/logo";

export type StatusAction = {
  label: string;
  href?: string;
  onClick?: () => void;
  primary?: boolean;
  /** Opens outside this window (the public site from the installed workspace). */
  external?: boolean;
};

/**
 * Full-viewport status page in the public homepage language (dark, display type, lime). The
 * status code's pixel wipe is the one brand moment (design.md); it is decorative (the code is
 * aria-hidden), skipped with reduced motion, and the title, description and actions are
 * readable from the server HTML on, never held back by it.
 */
export function StatusScreen({
  code,
  title,
  description,
  reference,
  referenceLabel = "代碼",
  actions,
  children,
  home = { href: "/", label: "HsuLab，回到首頁" },
}: {
  /** Where the logo leads: the home page, or the workspace for its own pages. */
  home?: { href: string; label: string };
  code: string;
  title: string;
  description: ReactNode;
  /**
   * A code to quote to support (`ERR_AUTH_UNAVAILABLE`). Not on the page (DESIGN.md §6: no
   * internal codes); behind an ⓘ in the corner.
   */
  reference?: string;
  /** The word before the code: 代碼, or Code on English pages. */
  referenceLabel?: string;
  actions: StatusAction[];
  children?: ReactNode;
}) {
  return (
    <main className="status-screen" aria-labelledby="status-screen-title">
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
      {reference && <Reference label={referenceLabel} code={reference} />}
    </main>
  );
}

/** ⓘ in the corner: opens 「代碼 ERR_…」, selectable, for a support request. */
function Reference({ label, code }: { label: string; code: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <p className="status-screen__foot">
      <button
        type="button"
        className="status-screen__info"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">i</span>
      </button>
      <span id={id} className="status-screen__detail" hidden={!open}>
        {label} {code}
      </span>
    </p>
  );
}
