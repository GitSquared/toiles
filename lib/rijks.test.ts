import assert from "node:assert/strict";
import { test } from "node:test";
import { metadataSchema } from "./paintings";
import { asRijksCandidate, rijks } from "./sources/rijks";
import { SOURCES } from "./sources/source";

const aat = (suffix: string) => `http://vocab.getty.edu/aat/${suffix}`;
const domain = "https://creativecommons.org/publicdomain/mark/1.0/";
const zero = "https://creativecommons.org/publicdomain/zero/1.0/";
const note = (content: string) => ({ content, classified_as: [{ id: "https://vocab.getty.edu/aat/300460240" }] });
const image = {
  access_point: [{ id: "https://iiif.micr.io/hodeb/full/max/0/default.jpg" }],
  referred_to_by: [note(domain)],
};
const page = {
  access_point: [{ id: "https://www.rijksmuseum.nl/nl/collectie/object/SK-A-1935--d27d7ce1f58c87131f14425799c2d0a4" }],
};
const rembrandt = {
  id: "https://id.rijksmuseum.nl/200106038",
  type: "HumanMadeObject",
  classified_as: [{ equivalent: [{ id: aat("300033618") }] }],
  identified_by: [
    { content: "Landschap met stenen brug", classified_as: [{ id: aat("300417200") }] },
    { content: "Landscape with Stone Bridge", classified_as: [{ id: aat("300417200") }],
      language: [{ id: aat("300388277") }] },
  ],
  produced_by: {
    part: [{ carried_out_by: [{ notation: [{ "@language": "en", "@value": "Rembrandt van Rijn" }] }] }],
    timespan: { identified_by: [{ content: "c. 1638" }] },
  },
  referred_to_by: [{ content: "Purchased with the support of the Vereniging Rembrandt", classified_as: [{ id: aat("300026687") }] }],
  subject_of: [{ digitally_carried_by: [image] }, { digitally_carried_by: [page] }],
};

const use = (...carriers: object[]) => ({ ...rembrandt, subject_of: [{ digitally_carried_by: carriers }] });
const convert = (value: unknown) => asRijksCandidate(value, "200106038");
const details = (body: object) => new Response(JSON.stringify(body), { headers: { "content-type": "application/ld+json; charset=UTF-8" } });

test("Rijksmuseum reproductions retain their exact image-level mark and collection attribution", () => {
  const item = convert(rembrandt)!;
  assert.equal(item.id, "rijks-200106038");
  assert.equal(item.title, "Landscape with Stone Bridge");
  assert.equal(item.artist, "Rembrandt van Rijn");
  assert.equal(item.date, "c. 1638");
  assert.equal(item.sourceUrl, page.access_point[0]!.id);
  assert.match(item.creditLine!, /Purchased .*; Rijksmuseum, Amsterdam/);
  assert.equal(item.license, "Public Domain Mark 1.0");
  assert.equal(item.upstreamImage, "https://iiif.micr.io/hodeb/full/1200,/0/default.jpg");
  assert.equal(item.subject, "landscape");
  assert.equal(convert(use(page, { ...image, referred_to_by: [note(zero)] }))?.license, "CC0");
  assert.equal(metadataSchema.safeParse({ ...item, id: "nga-1", sourceName: SOURCES.nga.sourceName,
    sourceUrl: "https://www.nga.gov/content/ngaweb/Collection/art-object-page.1.html" }).success, false);
});

test("Rijksmuseum rejects missing, inherited, conflicting and cross-carrier rights", () => {
  const missing = { ...image, referred_to_by: [] };
  assert.equal(convert(use(page, missing)), null);
  assert.equal(convert({ ...use(page, missing), referred_to_by: [note(zero)] }), null);
  assert.equal(convert(use(page, missing, { access_point: [], referred_to_by: [note(zero)] })), null);
  assert.equal(convert(use(page, image, missing)), null);
  assert.equal(convert(use(page, { ...image, referred_to_by: [note(domain), note(zero)] })), null);
  assert.equal(convert(use(page, { ...image, referred_to_by: [note("https://creativecommons.org/licenses/by/4.0/")] })), null);
  assert.equal(convert(use(page, { ...image, access_point: [{ id: "https://example.test/hodeb/full/max/0/default.jpg" }] })), null);
  assert.equal(convert({ ...rembrandt, classified_as: [] }), null);
  assert.equal(convert({ ...rembrandt, id: "https://id.rijksmuseum.nl/2" }), null);
});

test("Rijksmuseum bounds discovery and never follows returned URLs or redirects", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(init.redirect, "error");
    calls.push(url.href);
    if (url.origin === "https://data.rijksmuseum.nl") {
      assert.equal(url.searchParams.get("type"), "painting");
      assert.equal(url.searchParams.get("imageAvailable"), "true");
      assert.ok(url.searchParams.get("title"));
      return details({
        orderedItems: [{ id: "https://example.test/private" }, ...Array.from({ length: 60 }, (_, i) =>
          ({ id: `https://id.rijksmuseum.nl/${200106038 + i}` }))],
        next: { id: "https://example.test/next" },
      });
    }
    assert.equal(url.origin, "https://id.rijksmuseum.nl");
    assert.equal((init.headers as Record<string, string>).Accept, "application/ld+json");
    return details({ ...rembrandt, id: url.href });
  });
  const result = await rijks.collect("2026-12-10");
  assert.equal(result.length, 12);
  assert.equal(calls.length, 13);
  assert.equal(await rijks.fetchById("200106038").then((item) => item?.id), "rijks-200106038");
  assert.equal(await rijks.fetchById("../200106038"), null);
});
