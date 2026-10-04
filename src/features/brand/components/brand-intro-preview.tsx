import gsap from "gsap";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { Logo } from "./logo";
import { MARK_ASPECT } from "../lib/mark";
import { CANVAS_SPAN, createMarkIntro } from "../lib/mark-intro";
import { addMarkIntroMotion, INTRO_MOMENTS } from "../lib/intro-timeline";

/** The approved mark with the same lift, camera and lettering sequence as the homepage loader. */
export function BrandIntroPreview() {
  const { t } = useI18n();
  const steps = t.brand.motionSteps;
  const root = useRef<HTMLDivElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const pausedRef = useRef(false);
  const introRef = useRef<ReturnType<typeof createMarkIntro> | null>(null);
  const toneRef = useRef<"light" | "dark">("light");
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(5);
  const [tone, setTone] = useState<"light" | "dark">("light");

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
        // A scrubbed or paused frame must survive a later DOM repaint. Keep this
        // renderer alive while switching palettes, without restarting its timeline.
        const intro = createMarkIntro(THREE, canvas, toneRef.current, {
          preserveDrawingBuffer: true,
        });
        introRef.current = intro;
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
            const index = INTRO_MOMENTS.reduce<number>((last, at, i) => (time >= at ? i : last), 0);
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
        const currentTime = Number(scrub.current?.value ?? 0);
        if (scrub.current) scrub.current.max = String(motion.duration());
        motion.time(currentTime);
        if (pausedRef.current) motion.pause();
        timeline.current = motion;
        intro.render();
        setReady(true);
        dispose = () => {
          resize.disconnect();
          motion.kill();
          timeline.current = null;
          introRef.current = null;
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
    <div className={`brand-motion brand-motion--${tone}`} ref={root}>
      <fieldset className="brand-motion__themes" aria-label={t.brand.background}>
        {(["light", "dark"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tone === value}
            onClick={() => {
              toneRef.current = value;
              setTone(value);
              introRef.current?.setTone(value);
              introRef.current?.render();
            }}
          >
            {value === "light" ? t.brand.onLight : t.brand.onDark}
          </button>
        ))}
      </fieldset>
      <div className="brand-motion__stage">
        <span
          className="brand-motion__lockup"
          style={{ "--aspect": MARK_ASPECT, "--canvas": CANVAS_SPAN } as CSSProperties}
        >
          <Logo wordmark tone={tone} />
          <canvas className="brand-motion__canvas" aria-hidden="true" />
        </span>
      </div>
      <div className="brand-motion__controls">
        <button
          className="brand-motion__toggle"
          type="button"
          disabled={!ready}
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
          disabled={!ready}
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
              disabled={!ready}
              aria-current={active === index ? "step" : undefined}
              onClick={() => {
                pausedRef.current = true;
                timeline.current?.pause().time(INTRO_MOMENTS[index]!);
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
      <div className="brand-motion__downloads">
        <p>{t.brand.videoDetails}</p>
        <div className="brand-downloads">
          <a href={`/brand/hsulab-intro-on-${tone}.mp4`} download>
            {t.brand.downloadVideo} · {tone === "light" ? t.brand.onLight : t.brand.onDark}
          </a>
        </div>
        <div className="brand-downloads">
          <span>
            {t.brand.frame}: {steps[active]!.name}
          </span>
          {(["svg", "png"] as const).map((format) => (
            <a
              key={format}
              href={`/brand/hsulab-intro-step-${active + 1}-on-${tone}.${format}`}
              download
              aria-label={`${t.brand.download} ${steps[active]!.name} ${format.toUpperCase()}`}
            >
              {format.toUpperCase()}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
