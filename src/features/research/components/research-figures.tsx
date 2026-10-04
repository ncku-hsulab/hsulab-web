import { useId, type ComponentProps, type ReactNode } from "react";
import { motion, type Variants } from "motion/react";

/**
 * Line drawings in the homepage figure vocabulary; decorative only. Every stroke draws
 * itself in order (structure first, the lime accent last) when the parent svg switches
 * from the "hidden" to the "shown" variant. Opacity tiers live in CSS as stroke/fill
 * opacity, so animating element opacity never overrides them.
 */
const ease = [0.65, 0, 0.35, 1] as const;
const draw: Variants = {
  hidden: { pathLength: 0, opacity: 0 },
  shown: (order: number) => ({
    pathLength: 1,
    opacity: 1,
    transition: {
      pathLength: { duration: 0.9, delay: order * 0.09, ease },
      opacity: { duration: 0.01, delay: order * 0.09 },
    },
  }),
};
const accent: Variants = {
  hidden: { pathLength: 0, opacity: 0 },
  shown: (order: number) => ({
    pathLength: 1,
    opacity: 1,
    transition: {
      pathLength: { duration: 1.2, delay: order * 0.09, ease },
      opacity: { duration: 0.01, delay: order * 0.09 },
    },
  }),
};
const pop: Variants = {
  hidden: { opacity: 0, scale: 0.4 },
  shown: (order: number) => ({
    opacity: 1,
    scale: 1,
    transition: { delay: order * 0.09, type: "spring", stiffness: 420, damping: 22 },
  }),
};
const fade: Variants = {
  hidden: { opacity: 0 },
  shown: (order: number) => ({ opacity: 1, transition: { delay: order * 0.09, duration: 0.8 } }),
};

function VisionFigure() {
  // The dashed accent cannot use pathLength (it rewrites the dash pattern), so a solid
  // copy draws inside a mask and reveals the dashes along the curve.
  const mask = `vision-accent-${useId().replace(/:/g, "")}`;
  const curve = "M60 130 Q150 -10 250 120";
  return (
    <>
      <defs>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="320" height="200">
          <motion.path
            d={curve}
            variants={accent}
            custom={6}
            stroke="#fff"
            strokeWidth="6"
            fill="none"
          />
        </mask>
      </defs>
      <motion.path
        variants={draw}
        custom={0}
        className="figure-line"
        d="M40 160 L100 70 L270 70 L300 160 Z"
      />
      <motion.path
        variants={draw}
        custom={2}
        className="figure-line figure-line--soft"
        d="M170 160 L185 70 M80 115 L285 115"
      />
      <motion.path
        variants={draw}
        custom={3}
        className="figure-line figure-line--soft"
        d="M185 70 L185 40 M168 160 L168 118"
      />
      <path className="figure-accent" d={curve} strokeDasharray="4 6" mask={`url(#${mask})`} />
      {[
        [96, 76],
        [150, 48],
        [206, 62],
      ].map(([x, y], index) => (
        <motion.rect
          key={`${x}`}
          variants={pop}
          custom={7 + index}
          className="figure-box"
          x={x! - 7}
          y={y! - 7}
          width="14"
          height="14"
        />
      ))}
      <motion.rect
        variants={pop}
        custom={11}
        className="figure-box figure-box--live"
        x="236"
        y="100"
        width="20"
        height="20"
      />
    </>
  );
}

function LanguageFigure() {
  const tokens = [30, 78, 126, 174, 222, 270];
  return (
    <>
      {tokens.map((x, index) => (
        <motion.rect
          key={x}
          variants={draw}
          custom={index * 0.6}
          className="figure-line"
          x={x - 18}
          y="130"
          width="36"
          height="16"
          rx="3"
        />
      ))}
      {tokens.map((x, index) => (
        <motion.path
          key={`d${x}`}
          variants={draw}
          custom={2 + index * 0.4}
          className="figure-line figure-line--soft"
          d={`M${x - 12} 160 H${x + 12} M${x - 8} 168 H${x + 6}`}
        />
      ))}
      <motion.path
        variants={draw}
        custom={5}
        className="figure-line figure-line--soft"
        d="M30 128 Q78 60 126 128 M78 128 Q150 30 222 128 M174 128 Q222 70 270 128"
      />
      <motion.path
        variants={accent}
        custom={7}
        className="figure-accent"
        d="M30 128 Q150 -20 270 128"
      />
      <motion.circle variants={pop} custom={15} className="figure-dot" cx="270" cy="128" r="4" />
    </>
  );
}

function CrossFigure() {
  const slices = [0, 1, 2, 3, 4, 5, 6];
  return (
    <>
      <motion.ellipse
        variants={fade}
        custom={8}
        className="figure-fill"
        cx="160"
        cy="100"
        rx="120"
        ry="26"
      />
      {slices.map((index) => {
        const y = 40 + index * 20;
        const rx = 50 + Math.sin(((index + 0.5) / slices.length) * Math.PI) * 70;
        return (
          <motion.ellipse
            key={index}
            variants={index === 3 ? accent : draw}
            custom={index === 3 ? 8 : index * 0.7}
            className={index === 3 ? "figure-accent" : "figure-line figure-line--soft"}
            cx="160"
            cy={y}
            rx={rx}
            ry={rx * 0.22}
          />
        );
      })}
      <motion.path
        variants={draw}
        custom={6}
        className="figure-line"
        d="M40 100 H280 M40 96 V104 M280 96 V104"
      />
    </>
  );
}

export const researchFigures = [VisionFigure, LanguageFigure, CrossFigure];

/** The svg frame shared by every figure; the caller decides when it plays. */
export function FigureFrame({
  children,
  ...motionProps
}: { children: ReactNode } & ComponentProps<typeof motion.svg>) {
  return (
    <motion.svg
      viewBox="0 0 320 200"
      aria-hidden="true"
      className="research-figure"
      {...motionProps}
    >
      {children}
    </motion.svg>
  );
}
