import assert from "node:assert/strict";
import { test } from "node:test";
import type { GetBlobResult } from "@vercel/blob";
import { paintingImageError, publishedPaintingImage } from "./painting-image-response";
import { MAX_IMAGE_BYTES } from "./paintings";

const id = "cma-171296";
const path = `/api/art/${id}`;
const canonical = `https://toiles.gaby.dev${path}`;
const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const metadata = {
  url: "https://private.example.invalid/art.jpg",
  downloadUrl: "https://private.example.invalid/art.jpg?download=1",
  pathname: "paintings/cma-171296.jpg",
  contentDisposition: "inline", cacheControl: "private",
  uploadedAt: new Date("2026-12-10"), etag: '"fixture-etag"',
};

function jpeg(contentType = "image/jpeg", size = bytes.length): GetBlobResult {
  return {
    statusCode: 200,
    stream: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } }),
    headers: new Headers(),
    blob: { ...metadata, contentType, size },
  };
}

function assertNotCached(response: Response) {
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("vercel-cdn-cache-control"), "no-store");
  assert.equal(response.headers.get("vercel-cache-tag"), null);
}

test("a successful canonical production JPEG uses a one-hour browser and a 30-day Vercel edge TTL", async () => {
  const response = await publishedPaintingImage(new Request(canonical), id, jpeg(), "production");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("etag"), '"fixture-etag"');
  assert.equal(response.headers.get("cache-control"), "private, max-age=3600");
  assert.equal(response.headers.get("vercel-cdn-cache-control"), "public, s-maxage=2592000");
  assert.equal(response.headers.get("vercel-cache-tag"), `painting-${id}`);
  assert.equal(response.headers.get("location"), null);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
});

test("preview, generated URL, query, credentials and range requests cannot populate the CDN", async () => {
  const cases: Array<[Request, string]> = [
    [new Request(canonical), "preview"],
    [new Request(canonical), "development"],
    [new Request(`https://toiles-production.vercel.app${path}`), "production"],
    [new Request(`https://toiles.gaby.dev.example.invalid${path}`), "production"],
    [new Request(`${canonical}?withdrawal-check=1`), "production"],
    [new Request(canonical, { headers: { authorization: "Bearer fixture" } }), "production"],
    [new Request(canonical, { headers: { cookie: "fixture=1" } }), "production"],
    [new Request(canonical, { headers: { "x-vercel-protection-bypass": "fixture" } }), "production"],
    [new Request(canonical, { headers: { range: "bytes=0-2" } }), "production"],
    [new Request(canonical, { method: "HEAD" }), "production"],
  ];
  for (const [request, environment] of cases) {
    const response = await publishedPaintingImage(request, id, jpeg(), environment);
    assert.equal(response.status, 200);
    assertNotCached(response);
    await response.body?.cancel();
  }
});

test("a 304 keeps the ETag but is not cacheable; errors are not cacheable", async () => {
  const conditional = await publishedPaintingImage(new Request(canonical), id, {
    statusCode: 304, stream: null, headers: new Headers(), blob: { ...metadata, contentType: null, size: null },
  }, "production");
  assert.equal(conditional.status, 304);
  assert.equal(conditional.headers.get("etag"), '"fixture-etag"');
  assertNotCached(conditional);
  for (const blob of [null, jpeg("text/html"), jpeg("image/jpeg", MAX_IMAGE_BYTES + 1)]) {
    const response = await publishedPaintingImage(new Request(canonical), id, blob, "production");
    assert.equal(response.status, 404);
    assertNotCached(response);
  }
  assertNotCached(paintingImageError(503));
});

test("versioned scans get a one-year edge TTL, short browser TTL and withdrawal tag", async () => {
  const revision = "a".repeat(64);
  const production = await publishedPaintingImage(new Request(`${canonical}/${revision}`), id, jpeg("image/jpeg", MAX_IMAGE_BYTES + 10), "production", revision);
  assert.equal(production.status, 200);
  assert.equal(production.headers.get("vercel-cache-tag"), `painting-${id}`);
  assert.equal(production.headers.get("vercel-cdn-cache-control"), "public, s-maxage=31536000");
  assert.equal(production.headers.get("cache-control"), "private, max-age=3600");
  assertNotCached(await publishedPaintingImage(new Request(canonical), id, jpeg(), "production", revision));
  assertNotCached(await publishedPaintingImage(new Request(`${canonical}/${revision}?withdrawal-check=1`), id, jpeg(), "production", revision));
  assert.equal((await publishedPaintingImage(new Request(canonical), id, jpeg(), "production", "invalid")).status, 404);
});
