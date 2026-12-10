import assert from "node:assert/strict";
import test from "node:test";
import { encode } from "jpeg-js";
import { blurPlaceholder, isPaintingBlurHash } from "./painting-blurhash";
import { missingPaintingHashes, withPaintingHashes } from "./blurhash-backfill";
import { blurHashFromJpeg, prepareThumbnail } from "./palette";

test("the bounded thumbnail and backfill agree on a real JPEG BlurHash", () => {
  const width = 64, height = 48;
  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    pixels[i * 4] = i % width < width / 2 ? 240 : 12;
    pixels[i * 4 + 1] = i % height < height / 2 ? 160 : 20;
    pixels[i * 4 + 3] = 255;
  }
  const bytes = encode({ data: pixels, width, height }, 90).data;
  const hash = blurHashFromJpeg(bytes);
  assert.ok(hash);
  assert.ok(isPaintingBlurHash(hash));
  assert.equal(prepareThumbnail(bytes)?.blurHash, hash);
  assert.equal(blurHashFromJpeg(new Uint8Array(0)), null);
  const placeholder = blurPlaceholder(hash);
  assert.ok(placeholder?.startsWith("data:image/bmp;base64,"));
  const bmp = Buffer.from(placeholder!.split(",")[1], "base64");
  assert.equal(bmp.length, 246);
  assert.equal(bmp.toString("ascii", 0, 2), "BM");
  assert.equal(bmp.readInt32LE(18), 8);
  assert.equal(bmp.readInt32LE(22), -8);
  assert.notDeepEqual(bmp.subarray(54, 57), bmp.subarray(75, 78));
  assert.equal(blurPlaceholder("bad"), undefined);
  assert.equal(blurPlaceholder(`${hash}\n`), undefined);
});

test("backfill applies only missing visible hashes, preserving edits and idempotence", () => {
  const original = [
    { id: "cma-147016", title: "Hidden" },
    { id: "cma-123", title: "Existing", blurHash: "old" },
    { id: "cma-124", title: "Recently changed" },
    { id: "cma-125", title: "New" },
  ];
  const pending = new Map([["cma-147016", "hash"], ["cma-123", "hash"], ["cma-124", "hash"], ["cma-125", "hash"]]);
  assert.deepEqual(missingPaintingHashes(original, new Set(["cma-124", "cma-147016"])), [original[2]]);
  const next = withPaintingHashes(original, pending);
  assert.equal(next.added, 2);
  assert.equal(next.paintings[0], original[0]);
  assert.equal(next.paintings[1], original[1]);
  assert.deepEqual(next.paintings[2], { ...original[2], blurHash: "hash" });
  assert.equal(withPaintingHashes(next.paintings, pending).added, 0);
});
