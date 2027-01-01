import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, encode } from "jpeg-js";
import { hasVisibleColor, prepareThumbnail, toneFromJpeg, toneFromPixels } from "./palette";

function jpegBytes(r: number, g: number, b: number, width = 8, height = 8): Uint8Array {
  const data = Buffer.alloc(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) {
    data[pixel * 4] = r;
    data[pixel * 4 + 1] = g;
    data[pixel * 4 + 2] = b;
    data[pixel * 4 + 3] = 255;
  }
  return new Uint8Array(encode({ data, width, height }, 90).data);
}

test("the light/dark label follows the tonal balance of the pixels", () => {
  const pixels = (r: number, g: number, b: number) =>
    new Uint8Array(Array.from({ length: 4 }, () => [r, g, b, 255]).flat());
  assert.equal(toneFromPixels(pixels(240, 238, 232), 2, 2).palette, "light");
  assert.equal(toneFromPixels(pixels(22, 20, 18), 2, 2).palette, "dark");
  // A warm, restrained sky is still light; the label is not about saturation.
  assert.equal(toneFromPixels(pixels(214, 196, 164), 2, 2).palette, "light");
});

test("a label decoded from a real JPEG is deterministic and image-derived", () => {
  const light = toneFromJpeg(jpegBytes(235, 233, 228));
  const dark = toneFromJpeg(jpegBytes(18, 22, 30));
  assert.equal(light?.palette, "light");
  assert.equal(dark?.palette, "dark");
  assert.equal(light?.width, 8);
  assert.equal(light?.height, 8);
  assert.deepEqual(toneFromJpeg(jpegBytes(235, 233, 228)), light);
  assert.equal(toneFromJpeg(new Uint8Array([1, 2, 3, 4])), null);
});

test("the curator thumbnail is bounded and keeps the source tone", () => {
  const source = jpegBytes(210, 205, 195, 1200, 600);
  const thumbnail = prepareThumbnail(source);
  assert.ok(thumbnail);
  assert.equal(thumbnail.palette, "light");
  assert.equal(thumbnail.width, 1200);
  assert.equal(thumbnail.height, 600);
  const decoded = decode(thumbnail.jpeg, { useTArray: true, formatAsRGBA: true });
  assert.equal(Math.max(decoded.width, decoded.height), 512);
  assert.ok(thumbnail.jpeg.length < source.length);
});


test("monochrome rejection tolerates minor channel noise without excluding subdued color", () => {
  assert.equal(prepareThumbnail(jpegBytes(150, 150, 150))?.hasColor, false);
  assert.equal(prepareThumbnail(jpegBytes(155, 151, 152))?.hasColor, false);
  assert.equal(prepareThumbnail(jpegBytes(164, 170, 179))?.hasColor, true);
  const pixels = new Uint8Array(100 * 4).fill(127);
  pixels.set([200, 80, 65, 255], 0);
  assert.equal(hasVisibleColor(pixels), false); // one stray colored pixel
  pixels.set([100, 120, 160, 255], 4);
  assert.equal(hasVisibleColor(pixels), true);
});
