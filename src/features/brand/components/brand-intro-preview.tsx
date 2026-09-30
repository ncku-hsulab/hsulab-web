import gsap from "gsap";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { Logo } from "./logo";
import { MARK_ASPECT } from "../lib/mark";
import { CANVAS_SPAN, createMarkIntro } from "../lib/mark-intro";
import { addMarkIntroMotion } from "../lib/intro-timeline";

const MOMENTS = [0.35, 1.2, 1.65, 2.7, 3.35, 4.05];

/** The approved mark with the same lift, camera and lettering sequence as the homepage loader. */
export function BrandIntroPreview() {
  const { t } = useI18n();
  const steps = t.brand.motionSteps;
  const root = useRef<HTMLDivElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const stage = root.current;
    if (!stage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = stage.querySelector("canvas")!;
    const svg = stage.querySelector<SVGSVGElement>(".logo__mark")!;
    const lockup = stage.querySelector<HTMLElement>(".brand-motion__lockup")!;
    const letters = [...stage.querySelectorAll<HTMLElement>(".logo__word span")];
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void import("three")
      .then((THREE) => {
        if (cancelled) return;
        const intro = createMarkIntro(THREE, canvas, "light");
        const resize = new ResizeObserver(() => {
          intro.resize();
          intro.render();
        });
        resize.observe(canvas);
        gsap.set(svg, { opacity: 0 });
        gsap.set(canvas, { opacity: 1 });
        gsap.set(letters, { yPercent: 110 });
        const markWidth = svg.getBoundingClientRect().width;
        const lockupWidth = lockup.getBoundingClientRect().width;
        const large = 2.2;
        gsap.set(lockup, {
          transformOrigin: "0 50%",
          x: (lockupWidth - large * markWidth) / 2,
          scale: large,
        });
        const motion = gsap.timeline({
          repeat: -1,
          repeatDelay: 1.3,
          onUpdate: () => {
            intro.render();
            const time = motion.time();
            if (scrub.current) scrub.current.value = String(time);
            if (readout.current) readout.current.value = `${time.toFixed(2)} s`;
            const index = MOMENTS.reduce((last, at, i) => (time >= at ? i : last), 0);
            setActive((previous) => (previous === index ? previous : index));
          },
        });
        motion
          .set(svg, { opacity: 0 }, 0)
          .set(canvas, { opacity: 1 }, 0)
          .set(letters, { yPercent: 110 }, 0)
          .set(lockup, { x: (lockupWidth - large * markWidth) / 2, scale: large }, 0);
        addMarkIntroMotion(motion, intro.state, intro.columns);
        motion.to(lockup, { x: 0, scale: 1, duration: 0.85, ease: "power3.inOut" }, 2.25);
        motion.set(svg, { opacity: 1 }, 3.12).set(canvas, { opacity: 0 }, 3.12);
        motion.to(
          letters,
          { yPercent: 0, duration: 0.55, stagger: 0.045, ease: "power3.out" },
          3.28,
        );
        if (scrub.current) scrub.current.max = String(motion.duration());
        if (pausedRef.current) motion.pause();
        timeline.current = motion;
        intro.render();
        dispose = () => {
          resize.disconnect();
          motion.kill();
          timeline.current = null;
          intro.dispose();
          gsap.set([lockup, svg, canvas, ...letters], { clearProps: "all" });
        };
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  return (
    <div className="brand-motion" ref={root}>
      <div className="brand-motion__stage">
        <span
          className="brand-motion__lockup"
          style={{ "--aspect": MARK_ASPECT, "--canvas": CANVAS_SPAN } as CSSProperties}
        >
          <Logo wordmark />
          <canvas className="brand-motion__canvas" aria-hidden="true" />
        </span>
      </div>
      <div className="brand-motion__controls">
        <button
          className="brand-motion__toggle"
          type="button"
          aria-label={paused ? t.brand.play : t.brand.pause}
          aria-pressed={paused}
          onClick={() => {
            pausedRef.current = !pausedRef.current;
            const motion = timeline.current;
            if (!pausedRef.current && motion && motion.time() >= motion.duration() - 0.02)
              motion.time(0);
            motion?.paused(pausedRef.current);
            setPaused(pausedRef.current);
          }}
        >
          {paused ? "▶" : "Ⅱ"}
        </button>
        <input
          ref={scrub}
          aria-label={t.brand.scrub}
          type="range"
          min="0"
          max="4.1"
          step="0.01"
          defaultValue="0"
          onChange={(event) => {
            pausedRef.current = true;
            timeline.current?.pause().time(Number(event.currentTarget.value));
            setPaused(true);
          }}
        />
        <output ref={readout}>0.00 s</output>
      </div>
      <ol className="brand-motion__steps">
        {steps.map((step, index) => (
          <li key={step.name}>
            <button
              type="button"
              aria-current={active === index ? "step" : undefined}
              onClick={() => {
                pausedRef.current = true;
                timeline.current?.pause().time(MOMENTS[index]!);
                setPaused(true);
              }}
            >
              <span className="brand-motion__number">0{index + 1}</span>
              <strong>{step.name}</strong>
              <span>{step.detail}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
