import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";
import { forwardRef } from "react";

/*
 * The one enter and exit full-screen focus views share (開始使用 and any later step screen),
 * tuned like the Portal's: a quick spring from slightly smaller and transparent, and the reverse
 * on leave. Only opacity and transform move; reduced motion gets a short fade. Render it as the
 * direct child of an `AnimatePresence` (or as an `asChild` host's element inside one) so the exit
 * runs; the screen takes input from its first frame and animates on mount only.
 */

const enter = { type: "spring", duration: 0.26, bounce: 0 } as const;
const leave = { duration: 0.18, ease: "easeIn" } as const;

export const FocusScreen = forwardRef<HTMLDivElement, HTMLMotionProps<"div">>(function FocusScreen(
  { style, ...props },
  ref,
) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      ref={ref}
      initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }}
      exit={
        reduced
          ? { opacity: 0, transition: { duration: 0.12 } }
          : { opacity: 0, scale: 0.985, transition: leave }
      }
      transition={reduced ? { duration: 0.12 } : enter}
      style={{ transformOrigin: "50% 40%", ...style }}
      {...props}
    />
  );
});
