import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { inspectArtwork, inspectWallpaper, hasWallpaperResolution, qualifyingOriginal, makeStorableOriginal, superiorScan } from "./artwork-original";
import { artworkUrl, candidateSchema } from "./paintings";
import { planPaintingOperation } from "./painting-cron";
import { asMetCandidate } from "./sources/met";

test("the original scan is identified by its exact bytes and a bigger crop is not an upgrade", async () => {
  const full = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#567" } }).jpeg().toBuffer();
  const result = await inspectArtwork(full);
  assert.deepEqual([result.width, result.height, result.imageBytes], [1200, 900, full.length]);
  assert.match(result.imageRevision, /^[a-f0-9]{64}$/);
  assert.equal(artworkUrl("met-437587", result.imageRevision), `/api/art/met-437587/${result.imageRevision}`);
  assert.equal(superiorScan({width: 600, height: 450}, result), true);
  assert.equal(superiorScan({width: 600, height: 300}, result), false);
  assert.equal(superiorScan(result, result), false);
  await assert.rejects(inspectArtwork(Buffer.from([0xff, 0xd8, 0xff, 0xd9])));
});

test("the Met scan is distinct from the model preview and must be the same eligible image", () => {
  const small = "https://images.metmuseum.org/CRDImages/ep/web-large/DP145942.jpg";
  const large = "https://images.metmuseum.org/CRDImages/ep/original/DP145942.jpg";
  const record = {
    isPublicDomain: true, classification: "Paintings", objectID: 437587,
    primaryImageSmall: small, primaryImage: large, title: "Marine",
    objectURL: "https://www.metmuseum.org/art/collection/search/437587",
  };
  const art = asMetCandidate(record);
  assert.equal(art?.upstreamImage, small);
  assert.equal(art?.originalImage, large);
  assert.equal(asMetCandidate({...record, primaryImage: large.replace("DP145942", "DP1")})?.originalImage, undefined);
  assert.equal(asMetCandidate({...record, isPublicDomain: false}), null);
  assert.equal(candidateSchema.safeParse({...art, originalImage: "https://example.com/image.jpg"}).success, false);
});

test("original rescan defaults to dry-run and only accepts bounded painting IDs", () => {
  const day = "2026-12-11";
  assert.deepEqual(planPaintingOperation("POST", day, {task: "originals", ids: ["met-437587", "met-437587"]}),
    {task: "originals", ids: ["met-437587"], apply: false});
  assert.deepEqual(planPaintingOperation("POST", day, {task: "originals", ids: ["met-437587"], apply: true}),
    {task: "originals", ids: ["met-437587"], apply: true});
  assert.deepEqual(planPaintingOperation("POST", day, {task: "originals", ids: ["https://example.com"], apply: true}),
    {error: "Invalid originals batch"});
  assert.deepEqual(planPaintingOperation("GET", day), {task: "weekly", day});
});

async function scan(width: number, height: number, background = "#678") {
  return sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();
}

test("actual decoded wallpaper bytes must meet both dimensions, including legacy reuse", async () => {
  for (const [width, height] of [[1600, 1083], [2560, 1439], [2559, 1440]]) {
    assert.equal(await inspectWallpaper(await scan(width, height)), null);
  }
  const exact = await inspectWallpaper(await scan(2560, 1440));
  assert.deepEqual([exact?.width, exact?.height], [2560, 1440]);
  assert.equal(hasWallpaperResolution({width: 3840, height: 1440}), true);
  assert.equal(await inspectWallpaper(Buffer.from([0xff, 0xd8, 0xff, 0xd9])).catch(() => null), null);
});

test("a small review scan can lead to a qualifying original of the same composition", async () => {
  const preview = await scan(1600, 1083);
  assert.equal(await inspectWallpaper(preview), null);
  const original = await qualifyingOriginal(preview, await scan(3200, 2166));
  assert.deepEqual([original?.info.width, original?.info.height], [3200, 2166]);
  assert.equal(await qualifyingOriginal(preview, await scan(2400, 1624)), null);
  assert.equal(await qualifyingOriginal(preview, await scan(3200, 1600)), null);
  const failed = await qualifyingOriginal(preview, Buffer.from([])).catch(() => null);
  assert.equal(failed, null);
  assert.equal(await inspectWallpaper(preview), null);
});

test("re-encoding to meet delivery constraints never enlarges a tiny TIFF", async () => {
  const low = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#ccc" } }).tiff().toBuffer();
  const original = await makeStorableOriginal(low);
  assert.deepEqual([original.info.width, original.info.height], [1200, 800]);
  assert.equal(hasWallpaperResolution(original.info), false);
});


test("wallpaper storage and original upgrade reject full-size grayscale images", async () => {
  const gray = await scan(3200, 2166, "#777");
  const colorPreview = await scan(1600, 1083);
  assert.equal((await inspectArtwork(gray)).hasColor, false);
  assert.equal(await inspectWallpaper(gray), null);
  assert.equal(await qualifyingOriginal(colorPreview, gray), null);
  assert.ok(await inspectWallpaper(await scan(2560, 1440, "#a4a8ae")));
});
