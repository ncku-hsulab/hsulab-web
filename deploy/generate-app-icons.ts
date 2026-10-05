import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { MARK, MARK_ASPECT, markSvg } from "../src/features/brand/lib/mark";

// Installed-app icons for the workspace PWA, from the approved mark (geometry in mark.ts).
// One artwork serves "any" and "maskable": the mark sits inside the central 60% so
// Android's circular or squircle masks never clip it; iOS rounds the corners itself.
const output = new URL("../public/app/", import.meta.url);
await mkdir(output, { recursive: true });
const background = "#171915";

function iconSvg(size: number) {
  const height = size * 0.6;
  const width = height * MARK_ASPECT;
  const x = (size - width) / 2;
  const y = (size - height) / 2;
  const mark = markSvg("dark").replace(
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
