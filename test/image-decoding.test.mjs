import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import {
  ImageBusyError,
  sniffImageFormat,
  withImageSlot,
} from "../src/server/image-decoding.server.ts";
import { PhotoError, processPhoto } from "../src/features/members/server/media.server.ts";
import { processShareImage } from "../src/features/site/server/site-seo.server.ts";

const crop = { x: 0, y: 0, width: 1, height: 1 };
const base = () => sharp({ create: { width: 64, height: 48, channels: 3, background: "#c00" } });
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
const refused = (code) => (error) => error instanceof PhotoError && error.code === code;

test("only the leading bytes of accepted raster formats pass the sniff", async () => {
  assert.equal(sniffImageFormat(await base().jpeg().toBuffer()), "jpeg");
  assert.equal(sniffImageFormat(await base().png().toBuffer()), "png");
  assert.equal(sniffImageFormat(await base().webp().toBuffer()), "webp");
  assert.equal(sniffImageFormat(await base().gif().toBuffer()), "gif");
  assert.equal(sniffImageFormat(await base().avif().toBuffer()), "heif");
  assert.equal(sniffImageFormat(await base().tiff().toBuffer()), null);
  assert.equal(sniffImageFormat(svg), null);
  assert.equal(sniffImageFormat(Buffer.from("%PDF-1.7\n")), null);
  assert.equal(sniffImageFormat(Buffer.from([0xff, 0xd8])), null, "too short to be a JPEG");
});

test("vector, document and other loaders stay blocked even if called directly", async () => {
  // Importing the decoding module blocked every loader but the accepted ones.
  await assert.rejects(sharp(svg).metadata());
  await assert.rejects(sharp(await base().tiff().toBuffer()).metadata());
  assert.equal((await sharp(await base().png().toBuffer()).metadata()).format, "png");
});

test("photos and the share image refuse unsniffed bytes before decoding, and still work", async () => {
  await assert.rejects(processPhoto(svg, "avatar", crop), refused("UNSUPPORTED"));
  await assert.rejects(
    processPhoto(await base().tiff().toBuffer(), "avatar", crop),
    refused("UNSUPPORTED"),
  );
  await assert.rejects(processShareImage(svg), refused("UNSUPPORTED"));
  await assert.rejects(
    processShareImage(await base().gif().toBuffer()),
    refused("UNSUPPORTED"),
    "the share image keeps its narrower list",
  );
  // A JPEG header on garbage reaches the decoder, which refuses it.
  await assert.rejects(
    processPhoto(Buffer.from([0xff, 0xd8, 0xff, 0, 1, 2, 3]), "avatar", crop),
    refused("INVALID"),
  );
  for (const input of [await base().jpeg().toBuffer(), await base().gif().toBuffer()]) {
    const out = await sharp(await processPhoto(input, "avatar", crop)).metadata();
    assert.deepEqual([out.format, out.width, out.height], ["webp", 512, 512]);
  }
  const share = await sharp(await processShareImage(await base().png().toBuffer())).metadata();
  assert.deepEqual([share.format, share.width, share.height], ["jpeg", 1200, 630]);
});

test("image work runs two at a time, queues a few and refuses beyond that", async () => {
  let running = 0;
  let peak = 0;
  const releases = [];
  const job = () =>
    withImageSlot(async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => releases.push(resolve));
      running--;
    });
  const jobs = Array.from({ length: 10 }, job);
  await assert.rejects(job(), (error) => error instanceof ImageBusyError);
  while (releases.length) {
    releases.shift()();
    await new Promise((resolve) => setImmediate(resolve));
  }
  await Promise.all(jobs);
  assert.equal(peak, 2);
});
