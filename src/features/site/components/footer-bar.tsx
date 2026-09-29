import type { ReactNode } from "react";
import { copyright } from "@/features/site/lib/copyright";

/**
 * The part every public footer shares: brand and links, then the copyright line with the way
 * back to the top. The homepage adds its large wordmark above it.
 */
export function FooterBar({
  brand,
  links,
  navLabel,
  affiliation,
  backToTop,
}: {
  brand?: ReactNode;
  links: ReactNode;
  navLabel: string;
  affiliation: string;
  backToTop: string;
}) {
  return (
    <>
      <div className="footer-bar__main">
        {brand}
        <nav aria-label={navLabel} className="footer-bar__nav">
          {links}
        </nav>
      </div>
      <div className="footer-bar__legal">
        <small>{copyright(affiliation)}</small>
        <a href="#top">{backToTop}</a>
      </div>
    </>
  );
}
