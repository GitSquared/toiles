import assert from "node:assert/strict";
import { test } from "node:test";
import index from "../data/staedel-open-access.json";
import { fetchCandidate } from "./sources";
import { asStaedelCandidate, staedel } from "./sources/staedel";

test("Städel retains the official picture mark, work identity and credit", async () => {
  const match = await fetchCandidate("staedel-1821");
  assert.equal(match?.title, "Mountains in the Rising Fog");
  assert.equal(match?.artist, "Caspar David Friedrich");
  assert.equal(match?.date, "ca. 1835");
  assert.equal(match?.sourceName, "Städel Museum");
  assert.equal(match?.license, "Public Domain Mark 1.0");
  assert.equal(match?.creditLine, "Städel Museum, Frankfurt am Main");
  assert.equal(match?.sourceUrl, "https://sammlung.staedelmuseum.de/en/work/mountains-in-the-rising-fog");
  assert.equal(match?.upstreamImage, "https://cdn.staedelmuseum.de/images/94/0d/1821/thumb-xl.jpg");
});

test("Städel refuses missing picture rights, unknown hosts, and mismatched image ids", () => {
  const given = index[0]!;
  assert.equal(asStaedelCandidate({ ...given, pictureCopyright: "" }), null);
  assert.equal(asStaedelCandidate({ ...given, pictureCopyright: "CC BY-NC" }), null);
  assert.equal(asStaedelCandidate({ ...given, museumId: "123" }), null);
  assert.equal(asStaedelCandidate({ ...given, image: given.image.replace("cdn.staedelmuseum.de", "example.com") }), null);
  assert.equal(asStaedelCandidate({ ...given, image: given.image.replace("thumb-xl.jpg", "original.jpg") }), null);
  assert.equal(asStaedelCandidate({ ...given, url: "https://sammlung.staedelmuseum.de/en/search" }), null);
});

test("Städel keeps a unique bounded shortlist without reading pages at runtime", async () => {
  assert.ok(index.length > 8 && index.length <= 80);
  assert.equal(new Set(index.map(({ museumId }) => museumId)).size, index.length);
  assert.ok(index.every((record) => asStaedelCandidate(record) !== null));
  const first = await staedel.collect("2026-12-10");
  const second = await staedel.collect("2026-12-11");
  assert.ok(first.length > 0 && first.length <= 8 && second.length > 0 && second.length <= 8);
  assert.ok(first.every(({ id }) => !second.some((art) => art.id === id)));
});
