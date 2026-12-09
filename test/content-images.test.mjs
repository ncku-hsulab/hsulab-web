import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import {
  contentImageIdsInStoredHtml,
  imagesMissingAlt,
  inspectRichHtml,
  sanitizeRichHtml,
} from "../src/features/rich-text/server/rich-content.server.ts";
import {
  ContentImageError,
  processContentImage,
} from "../src/features/rich-text/server/content-images.server.ts";
import {
  contentImageIdsIn,
  missingAltMessage,
} from "../src/features/rich-text/lib/content-images.ts";
import { requireImageAlt } from "../src/features/content/server/content-admin.functions.ts";

const id = `c${"a".repeat(24)}`;
const other = `c${"b".repeat(24)}`;
const src = `/media/content/${id}`;
const known = { known: new Map([[id, { width: 800, height: 600 }]]) };

test("saving keeps only uploads the actor may place, with their stored size", () => {
  const { html, removed } = inspectRichHtml(
    `<p>Intro</p><img src="${src}" alt="  A  lab bench " width="5" style="color:red" onerror="x()">` +
      `<img src="https://example.com/x.png" alt="external"><img src="data:image/png;base64,AA==">` +
      `<img src="/media/content/${other}" alt="not mine"><p alt="x">End</p>`,
    { images: known },
  );
  assert.equal(
    html,
    `<p>Intro</p><img src="${src}" alt="A lab bench" width="800" height="600"><p>End</p>`,
  );
  assert.deepEqual(
    removed.filter((entry) => entry.kind === "image"),
    [
      { kind: "image", name: "https://example.com/x.png", path: "img[2]", reason: "external" },
      { kind: "image", name: "data:image/png;base64,AA==", path: "img[3]", reason: "external" },
      { kind: "image", name: `/media/content/${other}`, path: "img[4]", reason: "unavailable" },
    ],
  );
  // Image attributes on other elements and anything extra on <img> are reported too.
  assert.ok(removed.some((entry) => entry.kind === "attribute" && entry.name === "onerror"));
  assert.ok(removed.some((entry) => entry.kind === "attribute" && entry.name === "style"));
  assert.ok(removed.some((entry) => entry.kind === "attribute" && entry.name === "alt"));
});

test("bodies without images (biographies) drop them; stored and published bodies keep them", () => {
  const body = `<p>Text</p><img src="${src}" alt="Bench" width="800" height="600">`;
  assert.equal(sanitizeRichHtml(body).html, "<p>Text</p>");
  assert.equal(inspectRichHtml(body).removed[0].name, "img");
  assert.equal(sanitizeRichHtml(body, { images: "stored" }).html, body);
  assert.equal(
    sanitizeRichHtml(body, { images: "published" }).html,
    `<p>Text</p><img src="${src}" alt="Bench" width="800" height="600" loading="lazy" decoding="async">`,
  );
  // A stored image without a usable size is not trusted.
  assert.equal(
    sanitizeRichHtml(`<p>x</p><img src="${src}">`, { images: "stored" }).html,
    "<p>x</p>",
  );
  // A body may be a single image, but not empty.
  assert.equal(sanitizeRichHtml(`<img src="${src}">`, { images: known }).text, "");
  assert.throws(() => sanitizeRichHtml(`<img src="https://example.com/x.png">`, { images: known }));
});

test("alt text is checked on publish only; the message names the images", () => {
  const draft = `<p>x</p><img src="${src}" width="1" height="1"><img src="${src}" alt=" " width="1" height="1"><img src="${src}" alt="ok" width="1" height="1">`;
  assert.deepEqual(imagesMissingAlt(draft), [
    { id, position: 1 },
    { id, position: 2 },
  ]);
  assert.doesNotThrow(() => requireImageAlt("PLAIN", draft));
  assert.throws(
    () => requireImageAlt("RICH_HTML", draft),
    (error) => error.code === "ALT_REQUIRED" && error.missingAlt.length === 2,
  );
  assert.equal(
    missingAltMessage([{ position: 2, field: "bodyEn" }]),
    "還有 1 張圖片沒有替代文字（英文內容第 2 張）。請在圖片下方填寫後再發布。",
  );
  assert.deepEqual(contentImageIdsIn(draft, `<a href="/media/content/${other}">`), [id, other]);
});

test("only an <img> that survives sanitising makes an image used (PoC: text and links do not)", () => {
  // Reproduces the audit's exploit: a victim's upload id written as text and as a link.
  const body = `<p>see /media/content/${id}</p><p><a href="/media/content/${id}">x</a></p>`;
  const stored = sanitizeRichHtml(body, { images: { known: new Map() } }).html;
  assert.match(stored, new RegExp(`/media/content/${id}`), "the sanitiser keeps the text and link");
  assert.doesNotMatch(stored, /<img/);
  assert.deepEqual(contentImageIdsInStoredHtml(stored), []);
  assert.deepEqual(contentImageIdsInStoredHtml(`<p>${src}</p>`, null, undefined), []);
  // A real placement, kept by the sanitiser, is a use; a mention beside it does not add one.
  const kept = sanitizeRichHtml(`<p>${other}</p><img src="${src}" alt="Bench">`, {
    images: known,
  }).html;
  assert.deepEqual(contentImageIdsInStoredHtml(kept), [id]);
  // An image the sanitiser removed (not placeable by the actor) leaves no trace to count.
  const refused = sanitizeRichHtml(`<p>x</p><img src="/media/content/${other}" alt="x">`, {
    images: known,
  }).html;
  assert.deepEqual(contentImageIdsInStoredHtml(refused), []);
});

test("uploads are re-encoded as WebP inside 2400 px without metadata; other files are refused", async () => {
  const photo = await sharp({
    create: { width: 3000, height: 1000, channels: 3, background: "#557a3c" },
  })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "should-not-survive" } }, orientation: 6 })
    .toBuffer();
  const { webp, width, height } = await processContentImage(photo);
  const meta = await sharp(webp).metadata();
  assert.equal(meta.format, "webp");
  // Orientation 6 turns the 3000 × 1000 photo upright before fitting it.
  assert.deepEqual([width, height, meta.width, meta.height], [800, 2400, 800, 2400]);
  assert.equal(meta.exif, undefined);
  assert.equal(meta.orientation, undefined);
  const small = await processContentImage(
    await sharp({ create: { width: 40, height: 30, channels: 4, background: "#fff0" } })
      .png()
      .toBuffer(),
  );
  assert.deepEqual([small.width, small.height], [40, 30], "never enlarged");
  const refused = (code) => (error) => error instanceof ContentImageError && error.code === code;
  await assert.rejects(
    processContentImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    refused("UNSUPPORTED"),
  );
  await assert.rejects(
    processContentImage(Buffer.alloc(8 * 1024 * 1024 + 1)),
    refused("TOO_LARGE"),
  );
  const truncated = (
    await sharp({ create: { width: 64, height: 64, channels: 3, background: "#000" } })
      .png()
      .toBuffer()
  ).subarray(0, 40);
  await assert.rejects(processContentImage(truncated), refused("INVALID"));
});
