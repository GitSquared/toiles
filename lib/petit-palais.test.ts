import assert from "node:assert/strict";
import { test } from "node:test";
import index from "../data/petit-palais-open-access.json";
import { fetchCandidate } from "./sources";
import { asPetitPalaisCandidate, petitPalais } from "./sources/petit-palais";

test("Petit Palais preserves the museum work, artwork credit and image-level CC0", async () => {
  const match = await fetchCandidate("petitpalais-160008006");
  assert.equal(match?.title, "Soleil couchant sur la Seine à Lavacourt, effet d'hiver");
  assert.equal(match?.artist, "Claude Monet");
  assert.equal(match?.date, "1880");
  assert.equal(match?.license, "CC0");
  assert.equal(match?.sourceName, "Petit Palais (Paris Musées)");
  assert.match(match!.creditLine!, /^Paris Musées \/ Petit Palais/);
  assert.match(match!.sourceUrl, /^https:\/\/www\.parismuseescollections\.paris\.fr\/fr\/petit-palais\/oeuvres\//);
  assert.match(match!.upstreamImage, /\/1280px-.*PPP439/);
});

test("Petit Palais refuses missing rights evidence, a mismatched accession or an arbitrary file", () => {
  const record = index.find(({ id }) => id === 160008006)!;
  assert.equal(asPetitPalaisCandidate({ ...record, museumRights: undefined }), null);
  assert.equal(asPetitPalaisCandidate({ ...record, commonsRights: "CC BY" }), null);
  assert.equal(asPetitPalaisCandidate({ ...record, accession: "PPP123" }), null);
  assert.equal(asPetitPalaisCandidate({ ...record, imageUrl: record.imageUrl + "?x=1" }), null);
  assert.equal(asPetitPalaisCandidate({ ...record, imageUrl: record.imageUrl.replace("/1280px-", "/640px-") }), null);
  assert.equal(asPetitPalaisCandidate({ ...record, imageUrl: record.imageUrl.replace("thumb.wikimedia.org", "example.org") }), null);
  assert.equal(asPetitPalaisCandidate({ ...record, sourceUrl: "https://www.parismuseescollections.paris.fr/fr/les-images-sous-droits" }), null);
});

test("Petit Palais offers only the bounded audited shortlist", async () => {
  const checked = await petitPalais.collect("2026-12-10");
  assert.ok(checked.length > 0 && checked.length <= 12);
  assert.equal(checked.length, index.length);
  assert.equal(new Set(checked.map(({ id }) => id)).size, checked.length);
  assert.equal(await petitPalais.fetchById("160000001"), null);
});
