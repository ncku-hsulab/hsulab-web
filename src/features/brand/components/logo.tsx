import { useId, type CSSProperties } from "react";
import { litMarkup, MARK_PATHS, type MarkTone, type MarkVariant } from "@/features/brand/lib/mark";

export type LogoProps = {
  /** "flat": two crisp tones themed by CSS variables (default). "lit": the 3D intro's light. */
  variant?: MarkVariant;
  /**
   * The background it sits on. "lime" is for lime surfaces, where the lime accent would
   * vanish: it turns ink. Contexts can also override the colours (see logo.css).
   */
  tone?: MarkTone | "lime";
  /** HSULAB beside the mark. */
  wordmark?: boolean;
  /** An entrance: the pieces settle in, the accent pops, the letters rise. */
  animate?: boolean;
  /** Frame the mark like the 3D intro's canvas (it fills the middle 75%). */
  padded?: boolean;
  /** The mark's size in px; the wordmark follows. Otherwise --logo-size from CSS (32px). */
  size?: number;
  className?: string;
};

/**
 * The HsuLab logo, everywhere on the site: change it here and every page follows. It is
 * decorative; label the link or heading around it. Its styles (logo.css) are linked by the
 * root document on every page.
 */
export function Logo({
  variant = "flat",
  tone = "light",
  wordmark = false,
  animate = false,
  padded = false,
  size,
  className,
}: LogoProps) {
  const id = `logo${useId().replace(/[^\w-]/g, "")}`;
  const classes = [
    "logo",
    `logo--${tone}`,
    variant === "lit" && "logo--lit",
    animate && "logo--animate",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const viewBox = padded ? "-46 -46 368 368" : "0 0 276 276";
  return (
    <span
      className={classes}
      aria-hidden="true"
      style={size ? ({ "--logo-size": `${size}px` } as CSSProperties) : undefined}
    >
      {variant === "lit" ? (
        <svg
          className="logo__mark"
          viewBox={viewBox}
          focusable="false"
          // Built from constants only (no user input), so the markup is safe to inline.
          dangerouslySetInnerHTML={{ __html: litMarkup(id, tone === "dark" ? "dark" : "light") }}
        />
      ) : (
        <svg className="logo__mark" viewBox={viewBox} focusable="false">
          <path className="logo__step" d={MARK_PATHS.lower} />
          <path className="logo__stem" d={MARK_PATHS.stem} />
          <path className="logo__accent" d={MARK_PATHS.accent} />
        </svg>
      )}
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
