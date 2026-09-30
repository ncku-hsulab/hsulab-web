import { useId, type CSSProperties } from "react";
import { MARK, MARK_ASPECT, markMarkup, viewBoxOf, type MarkTone } from "@/features/brand/lib/mark";

export type LogoProps = {
  /**
   * The background it sits on: sets the face colours. "lime" is for lime surfaces, where
   * the lime accent would vanish. Contexts can also override the colours (see logo.css).
   */
  tone?: MarkTone;
  /** HSULAB beside the mark. */
  wordmark?: boolean;
  /** An entrance: the mark rises into place, the accent pops, the letters rise. */
  animate?: boolean;
  /** The mark's size in px; the wordmark follows. Otherwise --logo-size from CSS (32px). */
  size?: number;
  className?: string;
};

const VIEW_BOX = viewBoxOf(MARK);

/**
 * The HsuLab logo, everywhere on the site: change it here and every page follows. It is
 * decorative; label the link or heading around it. Its styles (logo.css) are linked by the
 * root document on every page.
 */
export function Logo({
  tone = "light",
  wordmark = false,
  animate = false,
  size,
  className,
}: LogoProps) {
  const id = `logo${useId().replace(/[^\w-]/g, "")}`;
  const classes = ["logo", `logo--${tone}`, animate && "logo--animate", className]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      className={classes}
      aria-hidden="true"
      style={size ? ({ "--logo-size": `${size}px` } as CSSProperties) : undefined}
    >
      <svg
        className="logo__mark"
        viewBox={VIEW_BOX}
        focusable="false"
        style={{ width: `${MARK_ASPECT.toFixed(4)}em` }}
        // Built from constants only (no user input), so the markup is safe to inline.
        dangerouslySetInnerHTML={{ __html: markMarkup(id) }}
      />
      {wordmark && (
        <span className="logo__word">
          {[..."HSULAB"].map((letter, index) => (
            <span key={index} style={{ "--i": index } as CSSProperties}>
              {letter}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
