import assert from "node:assert/strict";
import { test } from "node:test";
import { gettyCandidate } from "./sources/getty";
import { SOURCES } from "./sources/source";

const asset = "https://media.getty.edu/iiif/image/2709b745-b312-4a5c-b0f8-884b4dca5cbc";
const source = "https://www.getty.edu/art/collection/object/103QT7";
const record = {
  "@type": "Painting", url: source, sameAs: source,
  name: "Sunrise (Marine)", creator: [{ name: "Claude Monet" }], temporal: "1872 or 1873",
  license: "http://creativecommons.org/publicdomain/zero/1.0/",
  thumbnailUrl: asset + "/full/!300,300/0/default.jpg",
};
const html = (r: object) => `<script type="application/ld+json">${JSON.stringify(r)}</script>`;
test("Getty adapts Monet's exact official CC0 image", () => {
  const result = gettyCandidate("103QT7", html(record));
  assert.equal(result?.id, "getty-103QT7");
  assert.equal(result?.upstreamImage, asset + "/full/1200,/0/default.jpg");
  assert.equal(result?.originalImage, asset + "/full/4096,/0/default.jpg");
  assert.equal(result?.license, "CC0");
});
test("Getty denies missing rights, incorrect object, and foreign image origins", () => {
  for (const patch of [{ license: undefined }, { license: "https://creativecommons.org/licenses/by/4.0/" },
    { url: source + "2" }, { sameAs: source + "2" }, { thumbnailUrl: record.thumbnailUrl.replace("media.getty.edu", "example.com") }]) {
    assert.equal(gettyCandidate("103QT7", html({ ...record, ...patch })), null);
  }
  assert(!SOURCES.getty.imageUrl(asset + "/full/1200,/0/default.jpg?next=https://example.com"));
});
