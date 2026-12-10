import assert from "node:assert/strict";
import { test } from "node:test";
import index from "../data/saam-open-access.json";
import { asSaamCandidate, saam } from "./sources/saam";
import { fetchCandidate } from "./sources";
import { SOURCES } from "./sources/source";

test("Smithsonian American Art Museum preserves its artwork and its CC0 image identity", async () => {
  const match = await fetchCandidate("saam-13575");
  assert.equal(match?.title, "Mountains in Colorado");
  assert.equal(match?.artist, "John Frederick Kensett");
  assert.equal(match?.sourceName, "Smithsonian American Art Museum");
  assert.match(match!.creditLine!, /^Smithsonian American Art Museum/);
  assert.equal(match?.license, "CC0");
  assert.equal(match?.subject, "landscape");
  assert.equal(match?.sourceUrl, "https://americanart.si.edu/collections/search/artwork/?id=13575");
  assert.equal(match?.upstreamImage, "https://ids.si.edu/ids/deliveryService?id=SAAM-1967.136.6_1&max=1280");
});

test("Smithsonian images require image-level CC0 and the bounded official asset path", () => {
  const record = index.artworks[0]!;
  assert.equal(asSaamCandidate({ ...record, mediaAccess: undefined, metadataAccess: "CC0" }), null);
  assert.equal(asSaamCandidate({ ...record, mediaAccess: "Usage conditions apply" }), null);
  assert.equal(asSaamCandidate({ ...record, asset: "https://example.test/1.jpg" }), null);
  assert.equal(asSaamCandidate({ ...record, asset: "NMAH-1967.136.6_1" }), null);
  const own = asSaamCandidate(record)!.upstreamImage;
  assert.equal(SOURCES.saam.imageUrl(own.replace("1280", "9999")), false);
  assert.equal(SOURCES.saam.imageUrl(own + "&url=https://example.com"), false);
  assert.equal(SOURCES.saam.imageUrl(own.replace("ids.si.edu", "example.com")), false);
});

test("Smithsonian discovery rotates bounded pages from tracked source shards", async () => {
  assert.equal(Object.keys(index.sha256).length, 16);
  assert.ok(Object.values(index.sha256).every((sha) => /^[a-f0-9]{64}$/.test(sha)));
  assert.equal(new Set(index.artworks.map(({ id }) => id)).size, index.artworks.length);
  assert.ok(index.artworks.every((record) => asSaamCandidate(record) !== null));
  const first = await saam.collect("2026-12-10");
  const second = await saam.collect("2026-12-11");
  assert.ok(first.length > 0 && first.length <= 12 && second.length > 0 && second.length <= 12);
  assert.ok(first.every(({ id }) => !second.some((art) => art.id === id)));
  assert.equal(await saam.fetchById("013575"), null);
});
