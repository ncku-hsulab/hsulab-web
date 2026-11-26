import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { MARK, MARK_ASPECT, markSvg } from "../src/features/brand/lib/mark";

import { MARK_LIME, type MarkTone } from "../src/features/brand/lib/mark";

// Installed-app icons from the approved mark (geometry in mark.ts). Two apps share a home
// screen or Dock, so each has its own tile: the website workspace (網站管理) is lime like the
// public site; the portal (單一入口) is dark. `--portal <dir>` writes the portal's set there.
// One artwork serves "any" and "maskable": the mark sits inside the central 60% so
// Android's circular or squircle masks never clip it; iOS rounds the corners itself.
const portalAt = process.argv.indexOf("--portal");
const portal = portalAt > 0 ? process.argv[portalAt + 1] : undefined;
const output = portal
  ? new URL(`file://${portal.replace(/\/?$/, "/")}`)
  : new URL("../public/app/", import.meta.url);
await mkdir(output, { recursive: true });
const [background, tone]: [string, MarkTone] = portal ? ["#171915", "dark"] : [MARK_LIME, "lime"];

function iconSvg(size: number) {
  const height = size * 0.6;
  const width = height * MARK_ASPECT;
  const x = (size - width) / 2;
  const y = (size - height) / 2;
  const mark = markSvg(tone).replace(
    "<svg ",
    `<svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" `,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${background}"/>${mark}</svg>`;
}

for (const [name, size] of [
  ["icon-192", 192],
  ["icon-512", 512],
  ["apple-touch-icon", 180],
] as const) {
  await sharp(Buffer.from(iconSvg(size)))
    .png()
    .toFile(new URL(`${name}.png`, output).pathname);
}
await writeFile(new URL("icon.svg", output), iconSvg(512));
console.log(`App icons written for a ${MARK.frame[2].toFixed(2)}-wide mark.`);
