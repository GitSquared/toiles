import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { inspectArtwork, superiorScan } from "./artwork-original";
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
