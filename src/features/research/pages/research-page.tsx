import { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, animate, motion, useReducedMotion } from "motion/react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicLayout } from "@/features/site/components/public-layout";
import { FigureFrame, researchFigures } from "@/features/research/components/research-figures";

/** The field whose heading has passed the middle of the viewport. */
function useCurrentField(count: number) {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const update = () => {
      const line = window.innerHeight * 0.5;
      let next = 0;
      for (let index = 0; index < count; index++) {
        const field = document.getElementById(`field-${index + 1}`);
        if (field && field.getBoundingClientRect().top <= line) next = index;
      }
      setCurrent(next);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [count]);
  return current;
}

/**
 * Glides to an in-page target, landing below the sticky header and index (scroll-margin).
 * Wheel, touch or keys cancel it; with reduced motion it jumps.
 */
function useGlide() {
  const reduced = useReducedMotion();
  const running = useRef<{ stop: () => void } | null>(null);
  useEffect(() => () => running.current?.stop(), []);
  return (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    running.current?.stop();
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    const to = target.getBoundingClientRect().top + window.scrollY - margin;
    history.replaceState(history.state, "", `#${id}`);
    const land = () => target.focus({ preventScroll: true });
    if (reduced) {
      window.scrollTo(0, to);
      land();
      return;
    }
    const cancel = () => running.current?.stop();
    const events = ["wheel", "touchstart", "keydown"] as const;
    const controls = animate(window.scrollY, to, {
      duration: Math.min(1.2, 0.5 + Math.abs(to - window.scrollY) / 2600),
      ease: [0.65, 0, 0.35, 1],
      onUpdate: (y) => window.scrollTo(0, y),
      onComplete: land,
    });
    events.forEach((name) => window.addEventListener(name, cancel, { passive: true, once: true }));
    running.current = {
      stop: () => {
        controls.stop();
        events.forEach((name) => window.removeEventListener(name, cancel));
        running.current = null;
      },
    };
  };
}

export function ResearchPage() {
  const { t, path } = useI18n();
  const reduced = useReducedMotion();
  const fields = [
    { name: t.research.vision, text: t.research.visionText, tags: t.research.visionTags },
    { name: t.research.language, text: t.research.languageText, tags: t.research.languageTags },
    { name: t.research.cross, text: t.research.crossText, tags: t.research.crossTags },
  ];
  const current = useCurrentField(fields.length);
  const glide = useGlide();
  const Stage = researchFigures[current]!;

  return (
    <PublicLayout current="research">
      <MotionConfig reducedMotion="user">
        <div className="inner-meta">{t.research.meta}</div>
        <h1>{t.nav.research}</h1>
        <p className="research-lede">{t.meta.researchDescription}</p>
        <nav className="research-index" aria-label={t.nav.research}>
          {fields.map((field, index) => (
            <a
              key={field.name}
              href={`#field-${index + 1}`}
              aria-current={current === index ? "true" : undefined}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                glide(`field-${index + 1}`);
              }}
            >
              {current === index && (
                <motion.span
                  layoutId="research-index-current"
                  className="research-index__current"
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                />
              )}
              <span className="research-index__number">{String(index + 1).padStart(2, "0")}</span>
              <span className="research-index__name">{field.name}</span>
            </a>
          ))}
        </nav>

        <div className="research-story">
          {/* Wide screens: one pinned stage that redraws for the field being read. */}
          <div className="research-stage" aria-hidden="true">
            <AnimatePresence mode="popLayout">
              <FigureFrame
                key={current}
                initial={reduced ? false : "hidden"}
                animate="shown"
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
              >
                <Stage />
              </FigureFrame>
            </AnimatePresence>
            <span className="research-stage__caption">
              FIG. {String(current + 1).padStart(2, "0")} / {String(fields.length).padStart(2, "0")}
            </span>
          </div>

          <ol className="research-fields">
            {fields.map(({ name, text, tags }, index) => {
              const Figure = researchFigures[index]!;
              return (
                <li
                  key={name}
                  id={`field-${index + 1}`}
                  tabIndex={-1}
                  className="research-field"
                  data-current={current === index || undefined}
                >
                  {/* Narrow screens: each field carries its own figure, drawn on entry. */}
                  <div className="research-field__figure" aria-hidden="true">
                    <FigureFrame
                      initial={reduced ? false : "hidden"}
                      whileInView="shown"
                      viewport={{ once: true, amount: 0.5 }}
                    >
                      <Figure />
                    </FigureFrame>
                  </div>
                  <div className="research-field__text">
                    <span className="research-field__number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h2>{name}</h2>
                    <p>{text}</p>
                    <p className="research-field__tags">{tags}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <a className="research-cta" href={path("/publications")}>
          <span>{t.research.outputs}</span>
          <span className="research-cta__arrow" aria-hidden="true">
            →
          </span>
        </a>
      </MotionConfig>
    </PublicLayout>
  );
}
