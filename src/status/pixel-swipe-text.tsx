/**
 * Adapted from Great UI PixelSwipeText by Saurabh Sharma (2024–2026).
 * Source: https://www.great-ui.com/r/pixel-swipe-text.json
 * License: https://github.com/Saurabh-2607/GreatUI/blob/main/LICENSE
 * Great UI Custom License: application use allowed; no standalone UI-kit redistribution.
 * Retains the two pixel-edged wipe bands and cover / hold / reveal timing; plays once on
 * mount instead of on scroll, drops the Motion dependency and honours reduced motion.
 */
import { useEffect, useRef, type ReactNode } from "react";

const CELL = 7;
const BAND = 52;
const FLICK = 0.34;
const OVER = 0.8;
const OFFSET = 150;
const DCOVER = 760;
const HOLD = 50;
const DREVEAL = 760;

function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number) {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;
  const fx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const fy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dfx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = fx(t) - x;
      const slope = dfx(t);
      if (Math.abs(error) < 1e-4 || Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    return fy(Math.min(1, Math.max(0, t)));
  };
}

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393) ^ (y * 668265263) ^ (seed * 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function PixelSwipeText({
  children,
  className,
  wipeColor,
  delay = 0,
  speed = 0.8,
}: {
  children: ReactNode;
  className?: string;
  wipeColor: string;
  /** Milliseconds before the wipe starts. */
  delay?: number;
  speed?: number;
}) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = containerRef.current;
    const text = textRef.current;
    const canvas = canvasRef.current;
    if (!element || !text || !canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let stopped = false;
    const context = canvas.getContext("2d");
    if (!context) return;
    const ease = cubicBezier(0.85, 0, 0.15, 1);
    text.style.visibility = "hidden";

    const start = () => {
      if (stopped) return;
      const box = element.getBoundingClientRect();
      const width = Math.max(1, Math.ceil(box.width));
      const height = Math.max(1, Math.ceil(box.height));
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const textColor = getComputedStyle(text).color || "#ecebe5";
      const offset = OFFSET * speed;
      const cover = DCOVER * speed;
      const revealStart = offset + cover + HOLD * speed;
      const revealLead = revealStart + offset;
      const end = revealLead + DREVEAL * speed;
      const began = performance.now();
      let shown = false;
      const segment = (t: number, from: number, to: number) =>
        t <= from ? 0 : t >= to ? 1 : ease((t - from) / (to - from));
      const edge = (edgeX: number, direction: number, seed: number) => {
        const first = Math.floor((edgeX - BAND) / CELL);
        const last = Math.ceil((edgeX + BAND) / CELL);
        for (let gx = first; gx <= last; gx++) {
          const centre = gx * CELL + CELL / 2;
          if (centre < 0 || centre > width) continue;
          const distance = direction * (centre - edgeX);
          for (let gy = 0; gy * CELL < height; gy++) {
            const chance = (distance / BAND) * 0.5 + 0.5 + (Math.random() - 0.5) * FLICK;
            if (chance > hash(gx, gy, seed))
              context.fillRect(gx * CELL, gy * CELL, CELL + OVER, CELL + OVER);
          }
        }
      };
      const bar = (fraction: number, color: string, seed: number) => {
        const left = fraction * width;
        const right = left + width;
        context.fillStyle = color;
        const solidLeft = Math.max(0, left + BAND);
        const solidRight = Math.min(width, right - BAND);
        if (solidRight > solidLeft) context.fillRect(solidLeft, 0, solidRight - solidLeft, height);
        edge(left, 1, seed);
        edge(right, -1, seed);
      };
      const tick = (now: number) => {
        if (stopped) return;
        const t = now - began;
        context.clearRect(0, 0, width, height);
        const lead =
          segment(t, 0, cover) - 1 + segment(t, revealLead, revealLead + DREVEAL * speed);
        const trail =
          segment(t, offset, offset + cover) -
          1 +
          segment(t, revealStart, revealStart + DREVEAL * speed);
        if (!shown && t >= revealStart) {
          text.style.visibility = "visible";
          shown = true;
        }
        bar(lead, wipeColor, 0);
        bar(trail, textColor, 91);
        if (t < end + 80) frame = requestAnimationFrame(tick);
        else context.clearRect(0, 0, width, height);
      };
      frame = requestAnimationFrame(tick);
    };
    const timer = window.setTimeout(() => {
      // Measure after the display font has loaded so the wipe covers the real glyph box.
      void document.fonts.ready.then(start);
    }, delay);

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, canvas.width, canvas.height);
      text.style.visibility = "visible";
    };
  }, [wipeColor, delay, speed]);

  return (
    <span ref={containerRef} className={className} data-pixel-swipe="">
      <span ref={textRef}>{children}</span>
      <canvas ref={canvasRef} aria-hidden="true" />
    </span>
  );
}
