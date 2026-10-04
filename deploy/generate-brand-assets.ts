import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import gsap from "gsap";
import sharp from "sharp";
import {
  MARK,
  MARK_ASPECT,
  MARK_CELLS,
  MARK_LIME_CELL,
  MARK_TONES,
  WORDMARK_PATH,
  WORDMARK_WIDTH,
  lockupSvg,
  markMarkup,
  markSvg,
  projectMark,
  viewBoxOf,
  type MarkTone,
} from "../src/features/brand/lib/mark";
import { INTRO_MOMENTS, sampleMarkIntro } from "../src/features/brand/lib/intro-timeline";
import { CANVAS_SPAN, INTRO_VIEWS } from "../src/features/brand/lib/mark-intro";

// Export approved artwork ahead of deployment. Downloads need no browser renderer or GPU.
const output = new URL("../public/brand/", import.meta.url);
await mkdir(output, { recursive: true });
const tones: MarkTone[] = ["light", "dark", "lime"];
const sizedSvg = (svg: string, width: number, height: number) =>
  svg.replace("<svg ", `<svg width="${width}" height="${height}" `);

for (const tone of tones) {
  for (const [kind, svg, width, height] of [
    ["mark", markSvg(tone), 1024, 1024],
    ["lockup", lockupSvg(tone), 2048, Math.ceil(2048 / (MARK_ASPECT + 0.3 + WORDMARK_WIDTH))],
  ] as const) {
    const name = `hsulab-${kind}-on-${tone}`;
    await writeFile(new URL(`${name}.svg`, output), svg);
    await sharp(Buffer.from(sizedSvg(svg, width, height)))
      .png()
      .toFile(new URL(`${name}.png`, output).pathname);
  }
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    const name = `hsulab-icon-on-${tone}-${size}`;
    const svg = sizedSvg(markSvg(tone), size, size);
    await writeFile(new URL(`${name}.svg`, output), svg);
    await sharp(Buffer.from(svg))
      .png()
      .toFile(new URL(`${name}.png`, output).pathname);
  }
}

const width = 1920;
const height = 1080;
const fps = 30;
const seconds = 5.4;
const markHeight = 180;
const wordX = MARK_ASPECT + 0.3;
const lockupWidth = (wordX + WORDMARK_WIDTH) * markHeight;
const large = 2.2;
const layout = { x: (lockupWidth - large * MARK_ASPECT * markHeight) / 2, scale: large };
const letters = Array.from({ length: 6 }, () => ({ y: 1.1 }));
const layoutTimeline = gsap.timeline({ paused: true });
layoutTimeline
  .to(layout, { x: 0, scale: 1, duration: 0.85, ease: "power3.inOut" }, 2.25)
  .to(letters, { y: 0, duration: 0.55, stagger: 0.045, ease: "power3.out" }, 3.28);
const glyphEdges = [0, 0.7, 1.41, 2.12, 2.8, 3.57, WORDMARK_WIDTH];

function motionSvg(time: number, tone: "light" | "dark") {
  layoutTimeline.time(time);
  const sample = sampleMarkIntro(time);
  const colour = MARK_TONES[tone];
  const h = markHeight * layout.scale;
  const left = (width - lockupWidth) / 2 + layout.x;
  const top = (height - h) / 2;
  const projection = projectMark(
    { ...sample.view, orthographic: sample.view.fov <= INTRO_VIEWS.logo.fov + 1e-6 },
    MARK_CELLS,
    MARK_LIME_CELL,
    (x, z) => Math.max(0.001, sample.rise(x, z)),
  );
  const canvasSize = CANVAS_SPAN * h;
  const mark =
    time < 3.12
      ? `<svg x="${left + ((MARK_ASPECT - CANVAS_SPAN) * h) / 2}" y="${(height - canvasSize) / 2}" width="${canvasSize}" height="${canvasSize}" viewBox="${viewBoxOf(projection)}">${markMarkup("video", { projection, tone, tops: colour.reveal, topsOpacity: sample.reveal })}</svg>`
      : `<svg x="${left}" y="${top}" width="${MARK_ASPECT * h}" height="${h}" viewBox="${viewBoxOf(MARK)}">${markMarkup("video", { tone })}</svg>`;
  const word = letters
    .map(({ y }, i) => {
      const x = glyphEdges[i]!;
      const w = glyphEdges[i + 1]! - x;
      return `<svg x="${left + (wordX + x) * h}" y="${top}" width="${w * h}" height="${h * 1.02}" viewBox="${x} 0 ${w} 1.02"><path fill="${colour.ink}" d="${WORDMARK_PATH}" transform="translate(0 ${y})"/></svg>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${tone === "light" ? "#f6f6f1" : "#0b0d0b"}"/>${mark}${word}</svg>`;
}

// FFmpeg is an optional maintainer tool; shipped assets are served directly in production.
const ffmpeg = process.env.BRAND_FFMPEG ?? "ffmpeg";
if (spawnSync(ffmpeg, ["-version"], { stdio: "ignore" }).status !== 0) {
  throw new Error("FFmpeg is required to generate the animation MP4 files.");
}
const frames = await mkdtemp(join(tmpdir(), "hsulab-brand-"));
try {
  for (const tone of ["light", "dark"] as const) {
    for (const [index, moment] of INTRO_MOMENTS.entries()) {
      const svg = motionSvg(moment, tone);
      const name = `hsulab-intro-step-${index + 1}-on-${tone}`;
      await writeFile(new URL(`${name}.svg`, output), svg);
      await sharp(Buffer.from(svg))
        .png()
        .toFile(new URL(`${name}.png`, output).pathname);
    }
    for (let frame = 0; frame < fps * seconds; frame++) {
      await sharp(Buffer.from(motionSvg(frame / fps, tone)))
        .png()
        .toFile(join(frames, `${String(frame).padStart(4, "0")}.png`));
    }
    const result = spawnSync(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-framerate",
        String(fps),
        "-i",
        join(frames, "%04d.png"),
        "-an",
        "-c:v",
        "libx264",
        "-profile:v",
        "high",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        new URL(`hsulab-intro-on-${tone}.mp4`, output).pathname,
      ],
      { stdio: "inherit" },
    );
    if (result.status !== 0) throw new Error(`FFmpeg failed for the ${tone} animation.`);
    console.log(`Exported ${tone}: ${width}×${height}, ${fps} fps, ${seconds} seconds.`);
  }
} finally {
  layoutTimeline.kill();
  await rm(frames, { recursive: true, force: true });
}
