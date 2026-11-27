import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import {
  MARK_ASPECT,
  MARK_LIME,
  MARK_TONES,
  WORDMARK_PATH,
  WORDMARK_WIDTH,
  markSvg,
} from "../src/features/brand/lib/mark";
import { DEFAULT_SHARE_IMAGE } from "../src/features/site/lib/share-meta";

// The default share image (og:image) for pages without their own picture. The mark and the
// HSULAB wordmark come from mark.ts as outlines; the name and affiliation lines are set in Noto Sans CJK TC,
// which must be installed where this runs (check the PNG: missing glyphs render as boxes).
const { width, height } = DEFAULT_SHARE_IMAGE;
const background = "#0b0d0b";
const tone = MARK_TONES.dark;
const left = 88;

// Wordmark: HSU in the ink colour, LAB and the full stop in lime, as in the homepage title.
const wordHeight = 132;
const wordTop = 170;
const labStart = 2.12; // Left edge of the L in the outlined wordmark (WORDMARK_WIDTH units).
const stop = wordHeight * 0.2;
const wordmark = `<defs><clipPath id="hsu"><rect x="0" y="-0.1" width="${labStart}" height="1.2"/></clipPath><clipPath id="lab"><rect x="${labStart}" y="-0.1" width="${WORDMARK_WIDTH}" height="1.2"/></clipPath></defs>
<g transform="translate(${left} ${wordTop}) scale(${wordHeight})">
<path d="${WORDMARK_PATH}" fill="${tone.ink}" clip-path="url(#hsu)"/>
<path d="${WORDMARK_PATH}" fill="${MARK_LIME}" clip-path="url(#lab)"/>
</g>
<rect x="${(left + (WORDMARK_WIDTH + 0.08) * wordHeight).toFixed(1)}" y="${(wordTop + wordHeight - stop).toFixed(1)}" width="${stop.toFixed(1)}" height="${stop.toFixed(1)}" fill="${MARK_LIME}"/>`;

const font = `font-family="Noto Sans CJK TC, sans-serif"`;
const names = `<text x="${left}" y="410" ${font} font-size="38" font-weight="500" fill="${tone.ink}"><tspan fill="${MARK_LIME}" font-weight="700">H</tspan>ealth, <tspan fill="${MARK_LIME}" font-weight="700">S</tspan>ports, and <tspan fill="${MARK_LIME}" font-weight="700">U</tspan>plift Lab</text>`;

// Affiliation only; the lab's full name stays English in share images.
const affiliation = `<text x="${left}" y="462" ${font} font-size="26" font-weight="400" fill="${tone.lit}">NCKU · Miin Wu School of Computing</text>
<text x="${left}" y="502" ${font} font-size="24" font-weight="400" fill="${tone.lit}">國立成功大學 敏求智慧運算學院</text>`;

// The mark, large on the right, vertically centred.
const markHeight = 300;
const markWidth = markHeight * MARK_ASPECT;
const mark = markSvg("dark").replace(
  "<svg ",
  `<svg x="${(width - left - markWidth).toFixed(1)}" y="${((height - markHeight) / 2).toFixed(1)}" width="${markWidth.toFixed(1)}" height="${markHeight}" `,
);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="${width}" height="${height}" fill="${background}"/>
${wordmark}
${names}
<rect x="${left}" y="548" width="56" height="4" fill="${MARK_LIME}"/>
${affiliation}
${mark}
</svg>`;

const output = new URL(`../public${DEFAULT_SHARE_IMAGE.path}`, import.meta.url);
await mkdir(new URL("./", output), { recursive: true });
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(output.pathname);
console.log(`Share image written to public${DEFAULT_SHARE_IMAGE.path}.`);
