import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { PublicLayout } from "@/features/site/components/public-layout";
import { useI18n } from "@/lib/i18n/use-i18n";
import {
  BRAND_OPTIONS,
  optionFrame,
  randomBrandOption,
  type BrandOption,
} from "@/features/brand/lib/brand-options";
import type { MarkProjection } from "@/features/brand/lib/mark";
import "@/features/brand/styles/brand-explorer.css";

const byId = new Map(BRAND_OPTIONS.map((option) => [option.id, option]));
const boundsCache = new WeakMap<
  BrandOption,
  { final: MarkProjection; cx: number; width: number; height: number; bottom: number }
>();
function boundsFor(option: BrandOption) {
  let bounds = boundsCache.get(option);
  if (bounds) return bounds;
  const final = optionFrame(option, 1);
  const points = final.faces.flatMap((face) => face.points);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const bottom = Math.max(
    ...final.faces
      .filter((face) => option.faces[face.kind] !== "transparent")
      .flatMap((face) => face.points.map(([, y]) => y)),
  );
  bounds = {
    final,
    cx: (minX + maxX) / 2,
    width: maxX - minX,
    height: Math.max(...ys) - Math.min(...ys),
    bottom,
  };
  boundsCache.set(option, bounds);
  return bounds;
}

function draw(canvas: HTMLCanvasElement, option: BrandOption, projection: MarkProjection) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.min(512, Math.round(rect.width * dpr));
  const height = Math.min(512, Math.round(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const bounds = boundsFor(option);
  const scale = Math.min(width / bounds.width, height / bounds.height) * 0.96;
  ctx.fillStyle = option.palette.background;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2 - bounds.cx * scale, height - bounds.bottom * scale);
  ctx.scale(scale, scale);
  for (const face of projection.faces) {
    const role = option.faces[face.kind];
    const colour = role === "transparent" ? option.palette.background : option.palette[role];
    ctx.fillStyle = colour;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    face.points.forEach(([px, py], index) => (index ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function Lockup({ option, still }: { option: BrandOption; still?: boolean }) {
  return (
    <div
      className={`brand-lockup${still ? " brand-lockup--still" : " brand-lockup--motion"}`}
      style={{ background: option.palette.background, color: option.palette.ink }}
    >
      <span className="brand-lockup__pair">
        <canvas
          data-brand-mark={option.id}
          data-still={still ? "true" : undefined}
          aria-hidden="true"
        />
        <span className="brand-lockup__word" aria-hidden="true">
          {still
            ? "HSULAB"
            : [..."HSULAB"].map((letter, index) => <span key={index}>{letter}</span>)}
        </span>
      </span>
    </div>
  );
}

function Preview({
  option,
  large = false,
  english,
}: {
  option: BrandOption;
  large?: boolean;
  english: boolean;
}) {
  return (
    <div className={`brand-preview${large ? " brand-preview--large" : ""}`}>
      <div>
        <small>{english ? "MOTION" : "動畫"}</small>
        <Lockup option={option} />
      </div>
      <div>
        <small>{english ? "STATIC" : "靜態"}</small>
        <Lockup option={option} still />
      </div>
    </div>
  );
}

export function BrandExplorerPage() {
  const { locale, path } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const [option, setOption] = useState<BrandOption>(BRAND_OPTIONS[0]!);
  const [playing, setPlaying] = useState(true);
  const english = locale === "en";

  useEffect(() => {
    const saved = window.localStorage.getItem("hsulab-brand-option");
    if (!saved) return;
    let restored = byId.get(saved);
    if (!restored) {
      try {
        const parsed = JSON.parse(saved) as { baseId?: string; seed?: number };
        if (
          parsed.baseId &&
          byId.has(parsed.baseId) &&
          Number.isInteger(parsed.seed) &&
          parsed.seed! >= 0 &&
          parsed.seed! <= 0xffffffff
        ) {
          restored = randomBrandOption(parsed.baseId, parsed.seed!);
        }
      } catch {
        /* old saved choices simply fall back to H015-01 */
      }
    }
    if (restored) {
      // oxlint-disable-next-line react/set-state-in-effect -- browser-only saved choice is read after hydration
      setOption(restored);
    }
  }, []);

  useEffect(() => {
    const canvases = [
      ...(root.current?.querySelectorAll<HTMLCanvasElement>("canvas[data-brand-mark]") ?? []),
    ];
    const letters = [
      ...(root.current?.querySelectorAll<HTMLElement>(
        ".brand-lockup--motion .brand-lockup__word > span",
      ) ?? []),
    ];
    const visible = new Set<HTMLCanvasElement>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const canvas = entry.target as HTMLCanvasElement;
        if (entry.isIntersecting) visible.add(canvas);
        else visible.delete(canvas);
      }
    });
    canvases.forEach((canvas) => observer.observe(canvas));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const clock = { time: 0 };
    const render = () => {
      const time = reduced.matches || !playing ? 5.4 : clock.time;
      const projections = new Map<BrandOption, MarkProjection>();
      for (const canvas of visible) {
        const target =
          canvas.dataset.brandMark === option.id ? option : byId.get(canvas.dataset.brandMark!);
        if (target) {
          const still = Boolean(canvas.dataset.still);
          let projection = projections.get(target);
          if (!projection && !still) {
            projection = optionFrame(target, time / 5.4);
            projections.set(target, projection);
          }
          draw(canvas, target, still ? boundsFor(target).final : projection!);
        }
      }
    };
    const still = reduced.matches || !playing;
    gsap.set(letters, { yPercent: still ? 0 : 110, opacity: still ? 1 : 0 });
    const timeline = still
      ? undefined
      : gsap
          .timeline({ repeat: -1, onUpdate: render })
          .to(clock, { time: 5.4, duration: 5.4, ease: "none" }, 0)
          .to(
            letters,
            { yPercent: 0, opacity: 1, duration: 0.55, stagger: 0.045, ease: "power3.out" },
            3.28,
          )
          .set(letters, { opacity: 0, yPercent: 110 }, 5.39);
    render();
    return () => {
      timeline?.kill();
      observer.disconnect();
      gsap.set(letters, { clearProps: "transform,opacity" });
    };
  }, [playing, option]);

  const choose = (id: string) => {
    setOption(byId.get(id)!);
    window.localStorage.setItem("hsulab-brand-option", id);
  };
  const randomize = () => {
    const next = randomBrandOption(option.baseId, Math.floor(Math.random() * 2 ** 32));
    setOption(next);
    window.localStorage.setItem(
      "hsulab-brand-option",
      JSON.stringify({ baseId: next.baseId, seed: next.seed }),
    );
  };
  return (
    <PublicLayout>
      <div ref={root} className="brand-explorer" data-playing={playing}>
        <h1>{english ? "Logo proposals" : "標誌提案"}</h1>
        <div className="brand-explorer__toolbar">
          <a href={path("/brand")}>{english ? "← Brand assets" : "← 返回品牌素材"}</a>
          <div>
            <button type="button" onClick={randomize}>
              {english ? "Random camera + height" : "隨機鏡頭與高度"}
            </button>
            <button
              type="button"
              onClick={() => setPlaying((value) => !value)}
              aria-pressed={playing}
            >
              {playing ? (english ? "Pause" : "暫停") : english ? "Play" : "播放"}
            </button>
          </div>
        </div>
        <section className="brand-feature" aria-live="polite">
          <div>
            <p className="brand-feature__eyebrow">{english ? "SELECTED" : "目前選擇"}</p>
            <h2>{option.id}</h2>
            <p>
              {option.score === undefined
                ? english
                  ? "Live study"
                  : "隨機試看"
                : `${english ? "My score" : "我的評分"} ${option.score} / 100`}
            </p>
          </div>
          <Preview option={option} large english={english} />
        </section>
        <div className="brand-explorer__heading" id="brand-options">
          <h2>{english ? "Selected options" : "入選方案"}</h2>
          <p>{english ? "Scores are my visual judgment / 100" : "視覺評分為我的主觀判斷 / 100"}</p>
        </div>
        <div className="brand-choice-grid">
          {BRAND_OPTIONS.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              className="brand-choice"
              aria-pressed={candidate.id === option.id}
              aria-label={`${candidate.id}，${english ? "score" : "評分"} ${candidate.score}${candidate.id === option.id ? "，已選擇" : ""}`}
              onClick={() => choose(candidate.id)}
            >
              <Preview option={candidate} english={english} />
              <span className="brand-choice__caption">
                <b>{candidate.id}</b>
                <span>{candidate.score} / 100</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </PublicLayout>
  );
}
