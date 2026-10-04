/**
 * Article outline. On wide screens a sticky side list with the current section marked; on
 * phones a bottom capsule that morphs into the outline panel, adapted from Great UI
 * FloatingMenu by Saurabh Sharma (https://www.great-ui.com/r/floating-menu.json, Great UI
 * Custom License: application use allowed; no standalone UI-kit redistribution).
 */
import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useI18n } from "@/lib/i18n/use-i18n";

export type OutlineEntry = { id: string; text: string; level: 2 | 3 };

const surface = "post-outline-surface";
const morph = { type: "spring" as const, stiffness: 320, damping: 34, mass: 0.9 };

/** The section whose heading was passed most recently while reading. */
function useActiveSection(outline: OutlineEntry[]) {
  const [active, setActive] = useState(outline[0]?.id ?? "");
  useEffect(() => {
    const headings = outline
      .map((entry) => document.getElementById(entry.id))
      .filter((element): element is HTMLElement => Boolean(element));
    if (!headings.length) return;
    const update = () => {
      const line = window.innerHeight * 0.25;
      let current = headings[0]!.id;
      for (const heading of headings)
        if (heading.getBoundingClientRect().top <= line) current = heading.id;
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [outline]);
  return active;
}

function jumpTo(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  history.replaceState(history.state, "", `#${id}`);
}

function OutlineList({
  outline,
  active,
  onPick,
}: {
  outline: OutlineEntry[];
  active: string;
  onPick?: () => void;
}) {
  return (
    <ol className="post-outline__list">
      {outline.map((entry) => (
        <li key={entry.id} data-level={entry.level}>
          <a
            href={`#${entry.id}`}
            aria-current={entry.id === active ? "location" : undefined}
            onClick={(event) => {
              event.preventDefault();
              onPick?.();
              // Let the dialog close before scrolling so focus returns cleanly.
              requestAnimationFrame(() => jumpTo(entry.id));
            }}
          >
            {entry.text}
          </a>
        </li>
      ))}
    </ol>
  );
}

export function FloatingOutline({ outline }: { outline: OutlineEntry[] }) {
  const { t } = useI18n();
  const active = useActiveSection(outline);
  const [open, setOpen] = useState(false);
  const current = outline.find((entry) => entry.id === active) ?? outline[0];
  const index = current ? outline.indexOf(current) : 0;
  // Scrolling down slides the new section in from below; scrolling up, from above.
  const [step, setStep] = useState({ index, direction: 1 });
  if (step.index !== index) setStep({ index, direction: index > step.index ? 1 : -1 });
  const direction = step.direction;
  if (outline.length < 2 || !current) return null;
  return (
    <MotionConfig reducedMotion="user" transition={morph}>
      <div className="floating-outline">
        {!open && (
          <motion.button
            type="button"
            layout
            layoutId={surface}
            layoutCrossfade={false}
            className="floating-outline__pill"
            // The real radius (half of 52px): morphing from a clamped 999px looks round until the end.
            style={{ borderRadius: 26 }}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <motion.span layout="position" className="floating-outline__pill-inner">
              {/* The pill resizes with its text; the old text leaves out of flow so the new
                  one sets the width, and both are scale-corrected while the pill animates. */}
              <span className="floating-outline__progress" aria-hidden="true">
                <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                  <motion.span
                    key={index}
                    custom={direction}
                    initial={{ y: direction * 14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: direction * -14, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                  >
                    {String(index + 1).padStart(2, "0")}
                  </motion.span>
                </AnimatePresence>
                /{String(outline.length).padStart(2, "0")}
              </span>
              <span className="floating-outline__current">
                <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                  <motion.span
                    key={current.id}
                    layout="position"
                    custom={direction}
                    initial={{ y: direction * 18, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: direction * -18, opacity: 0 }}
                    transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
                  >
                    {current.text}
                  </motion.span>
                </AnimatePresence>
              </span>
              <span className="floating-outline__label">{t.posts.outline}</span>
            </motion.span>
          </motion.button>
        )}
      </div>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <AnimatePresence>
          {open && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="floating-outline__backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                />
              </Dialog.Overlay>
              <Dialog.Content asChild forceMount aria-describedby={undefined}>
                <motion.div
                  layoutId={surface}
                  layoutCrossfade={false}
                  className="floating-outline__panel"
                  style={{ borderRadius: 28 }}
                >
                  {/* The panel only clips (no scrollbars while it is scaled); this layer
                      undoes the scale, anchored bottom-centre like the capsule, and the
                      list scrolls in its own box. */}
                  <motion.div
                    layout="position"
                    layoutAnchor={{ x: 0.5, y: 1 }}
                    className="floating-outline__inner"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1, transition: { delay: 0.08, duration: 0.2 } }}
                    exit={{ opacity: 0, transition: { duration: 0.06 } }}
                  >
                    <div className="floating-outline__head">
                      <Dialog.Title>{t.posts.outlineLabel}</Dialog.Title>
                      <Dialog.Close className="floating-outline__close">{t.nav.close}</Dialog.Close>
                    </div>
                    <motion.div layoutScroll className="floating-outline__scroll">
                      <OutlineList
                        outline={outline}
                        active={active}
                        onPick={() => setOpen(false)}
                      />
                    </motion.div>
                  </motion.div>
                </motion.div>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>
    </MotionConfig>
  );
}

/** A thin lime line at the top of the viewport showing how far the article has been read. */
export function ReadingProgress({ target }: { target: string }) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const element = document.querySelector<HTMLElement>(target);
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      setProgress(total <= 0 ? 1 : Math.min(1, Math.max(0, -rect.top / total)));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [target]);
  return (
    <div
      className="reading-progress"
      style={{ transform: `scaleX(${progress})` }}
      aria-hidden="true"
    />
  );
}
