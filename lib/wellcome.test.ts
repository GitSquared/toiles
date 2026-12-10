import assert from "node:assert/strict";
import test from "node:test";
import { candidateSchema } from "./paintings";
import { asWellcomeCandidate } from "./sources/wellcome";

const location = {
  locationType: { id: "iiif-image" },
  url: "https://iiif.wellcomecollection.org/image/V0047488/info.json",
  license: { id: "pdm", url: "https://creativecommons.org/share-your-work/public-domain/pdm/" },
  accessConditions: [{ method: { id: "view-online" }, status: { id: "open" } }],
  credit: "Wellcome Collection",
};
const record = {
  type: "Image",
  source: {
    id: "vdqakhyc",
    type: "Work",
    title: "A Japanese landscape. Gouache painting by Matsuzaki.",
    genres: [{ concepts: [{ id: "nns7bsba" }] }],
    contributors: [{ primary: true, agent: { label: "Matsuzaki." } }],
  },
  locations: [location],
};

test("uses work identity, public-domain asset, canonical URL and accurate attribution", () => {
  const item = asWellcomeCandidate(record, "vdqakhyc");
  assert.ok(item);
  assert.equal(item.id, "wellcome-vdqakhyc");
  assert.equal(item.sourceUrl, "https://wellcomecollection.org/works/vdqakhyc");
  assert.equal(item.artist, "Matsuzaki.");
  assert.equal(item.creditLine, "Wellcome Collection");
  assert.equal(item.license, "Public Domain Mark 1.0");
  assert.equal(item.subject, "landscape");
  assert.equal(item.upstreamImage, "https://iiif.wellcomecollection.org/image/V0047488/full/1600,/0/default.jpg");
  assert.equal(candidateSchema.safeParse({ ...item, license: "CC0" }).success, false);
});

test("rejects missing and restricted or contradictory per-image rights", () => {
  const variants = [
    { ...location, license: undefined },
    { ...location, license: { id: "pdm", url: "https://example.com/public-domain/" } },
    { ...location, license: { id: "cc-by-nc", url: "https://creativecommons.org/licenses/by-nc/4.0/" } },
    { ...location, accessConditions: [] },
    { ...location, accessConditions: [{ method: { id: "view-online" }, status: { id: "restricted" } }] },
  ];
  for (const candidate of variants) {
    assert.equal(asWellcomeCandidate({ ...record, locations: [candidate] }), null);
    assert.equal(asWellcomeCandidate({ ...record, locations: [location, candidate] }), null);
  }
  assert.equal(asWellcomeCandidate({ ...record, locations: [{ ...location, url: "https://example.com/image/V0047488/info.json" }] }), null);
});

test("requires paintings and exact work identity, and doesn't override people-first subjects", () => {
  assert.equal(asWellcomeCandidate(record, "aaaaaaaa"), null);
  assert.equal(asWellcomeCandidate({ ...record, source: { ...record.source, genres: [{ label: "Paintings" }] } }), null);
  assert.equal(asWellcomeCandidate({ ...record, source: { ...record.source, title: "Saint Peter in a landscape" } })?.subject, "people");
});
