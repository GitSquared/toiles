import assert from "node:assert/strict";
import { test } from "node:test";
import index from "../data/tepapa-open-access.json";
import { candidateSchema } from "./paintings";
import { adapterForId, downloadPainting, fetchCandidate } from "./sources";
import { asTePapaCandidate, tepapa } from "./sources/tepapa";

test("Te Papa adds the exact attributed waterfront watercolor to a bounded discovery page", async () => {
  const page = await tepapa.collect("2026-12-13");
  assert.ok(page.length > 1 && page.length <= 6);
  assert.equal(new Set(page.map(({ id }) => id)).size, page.length);
  assert.equal(adapterForId("tepapa-41318"), tepapa);
  const known = await fetchCandidate("tepapa-41318");
  assert.ok(known);
  assert.deepEqual(known, page.find(({ id }) => id === known.id));
  assert.equal(known.title, "Kaikoura coast");
  assert.equal(known.artist, "Alfred Walsh");
  assert.match(known.creditLine ?? "", /1959-0021-1/);
  assert.equal(known.license, "No Known Copyright Restrictions");
  assert.equal(known.sourceUrl, "https://collections.tepapa.govt.nz/object/41318");
  assert.equal(known.upstreamImage, "https://co3-api-mediastorage.s3.ap-southeast-2.amazonaws.com/441469/preview");
  assert.equal(await fetchCandidate("tepapa-1"), null);
});

test("Te Papa refuses unknown image rights, nondownloadable and unapproved works", () => {
  const sample = index[0]!;
  assert.equal(asTePapaCandidate({ ...sample, imageRights: null }), null);
  assert.equal(asTePapaCandidate({ ...sample, imageRights: "CC BY" }), null);
  assert.equal(asTePapaCandidate({ ...sample, downloadable: false }), null);
  assert.equal(asTePapaCandidate({ ...sample, classification: ["works on paper"] }), null);
  assert.equal(asTePapaCandidate({ ...sample, mediaId: "441469" }), null);
  assert.equal(asTePapaCandidate({ ...sample, width: 300, height: 900 }), null);
  const valid = asTePapaCandidate(sample)!;
  assert.equal(candidateSchema.safeParse({ ...valid, upstreamImage: "https://other.s3.ap-southeast-2.amazonaws.com/441469/preview" }).success, false);
  assert.equal(candidateSchema.safeParse({ ...valid, upstreamImage: valid.upstreamImage.replace("/preview", "/full") }).success, false);
  assert.equal(candidateSchema.safeParse({ ...valid, license: "CC0" }).success, false);
});

test("Te Papa uses the same bounded JPEG download without redirects", async (t) => {
  const expected = (await fetchCandidate("tepapa-41318"))!.upstreamImage;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, expected);
    assert.equal(init.redirect, "error");
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
      headers: { "content-type": "image/jpeg" },
    });
  });
  assert.equal((await downloadPainting(expected)).length, 4);
});
