import assert from "node:assert/strict";
import { test } from "node:test";
import index from "../data/nga-open-access.json";
import { activeSource, sourceFacets } from "./gallery-filter";
import { museumInitials } from "./museum-marks";
import { asNgaCandidate, nga } from "./sources/nga";
import { fetchCandidate } from "./sources";
import { SOURCE_PAGE_SIZE, SOURCES } from "./sources/source";

test("NGA indexes the open-access primary image and preserves its artwork attribution", async () => {
  const match = await fetchCandidate("nga-82649");
  assert.equal(match?.title, "Italian Coast Scene with Ruined Tower");
  assert.equal(match?.artist, "Thomas Cole");
  assert.equal(match?.date, "1838");
  assert.equal(match?.license, "CC0");
  assert.equal(match?.sourceName, "National Gallery of Art (Washington)");
  assert.match(match!.creditLine!, /Courtesy National Gallery of Art, Washington/);
  assert.equal(match?.sourceUrl, "https://www.nga.gov/content/ngaweb/Collection/art-object-page.82649.html");
  assert.equal(match?.upstreamImage, "https://api.nga.gov/iiif/f93ecc14-9d5e-40db-937a-cd477eb0ca2c/full/1200,/0/default.jpg");
  assert.equal(match?.subject, "landscape");
  assert.equal(activeSource("nga", sourceFacets([match!])), "nga");
  assert.equal(museumInitials(match!.sourceName), "NGA");
});

test("NGA refuses ambiguous rights, invalid art identifiers and arbitrary URLs", () => {
  const record = index.artworks[0]!;
  assert.equal(asNgaCandidate({ ...record, openAccess: false }), null);
  assert.equal(asNgaCandidate({ ...record, openAccess: undefined }), null);
  assert.equal(asNgaCandidate({ ...record, openAccess: "1" }), null);
  assert.equal(asNgaCandidate({ ...record, objectId: -7 }), null);
  assert.equal(asNgaCandidate({ ...record, imageId: "../danger" }), null);
  assert.equal(SOURCES.nga.imageUrl("https://example.com/iiif/f93ecc14-9d5e-40db-937a-cd477eb0ca2c/full/1200,/0/default.jpg"), false);
  assert.equal(SOURCES.nga.imageUrl("https://api.nga.gov/iiif/f93ecc14-9d5e-40db-937a-cd477eb0ca2c/full/full/0/default.jpg"), false);
  assert.equal(SOURCES.nga.sourcePage("https://www.nga.gov/search"), false);
});

test("NGA discovery rotates bounded pages without fetching bulk museum data", async () => {
  assert.match(index.revision, /^[a-f0-9]{40}$/);
  assert.ok(index.artworks.length > SOURCE_PAGE_SIZE && index.artworks.length <= 384);
  assert.equal(new Set(index.artworks.map(({ objectId }) => objectId)).size, index.artworks.length);
  assert.ok(index.artworks.every((record) => asNgaCandidate(record) !== null));
  const dayOne = await nga.collect("2026-12-10");
  const dayTwo = await nga.collect("2026-12-11");
  assert.ok(dayOne.length > 0 && dayOne.length <= SOURCE_PAGE_SIZE);
  assert.ok(dayTwo.length > 0 && dayTwo.length <= SOURCE_PAGE_SIZE);
  assert.ok(dayOne.every(({ id }) => !dayTwo.some((art) => art.id === id)));
  assert.equal(await nga.fetchById("082649"), null);
});
