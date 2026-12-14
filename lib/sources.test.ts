import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_IMAGE_BYTES } from "./paintings";
import { asClevelandCandidate, cleveland } from "./sources/cleveland";
import { collectCandidates, downloadPainting, fetchCandidate } from "./sources";
import { asMetCandidate } from "./sources/met";
import { paintingId, sourceForId } from "./sources/source";

const clevelandItem = {
  id: 171296,
  title: "Vale of Kashmir",
  type: "Painting",
  creation_date: "1867",
  creditline: "Sundry Purchase Fund",
  share_license_status: "CC0",
  url: "https://clevelandart.org/art/2014.12",
  creators: [{ description: "Robert S. Duncanson", role: "artist" }],
  images: {
    web: {
      url: "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg",
      width: "900",
      height: "492",
    },
  },
};

const clevelandWatercolour = {
  ...clevelandItem,
  id: 159769,
  title: "Italian Landscape",
  type: "Drawing",
  technique: "watercolor over graphite",
};

const metItem = {
  objectID: 436535,
  isPublicDomain: true,
  classification: "Paintings",
  title: "Wheat Field with Cypresses",
  artistDisplayName: "Vincent van Gogh",
  objectDate: "1889",
  creditLine: "Purchase, The Annenberg Foundation Gift, 1993",
  objectURL: "https://www.metmuseum.org/art/collection/search/436535",
  primaryImageSmall: "https://images.metmuseum.org/CRDImages/ep/web-large/DP-42549-001.jpg",
  tags: [{ term: "Landscapes" }, { term: "Trees" }],
};

test("Cleveland requires CC0 for paintings and eligible works on paper", () => {
  const match = asClevelandCandidate(clevelandItem);
  assert.equal(match?.id, "cma-171296");
  assert.equal(match?.artist, "Robert S. Duncanson");
  assert.equal(match?.creditLine, "Sundry Purchase Fund");
  assert.equal(match?.sourceName, "The Cleveland Museum of Art");
  assert.equal(match?.sourceUrl, "https://clevelandart.org/art/2014.12");
  assert.equal(match?.license, "CC0");
  assert.equal(match?.subject, "landscape");
  assert.equal(match?.width, 900);
  assert.equal(asClevelandCandidate({ ...clevelandItem, share_license_status: null }), null);
  assert.equal(asClevelandCandidate({ ...clevelandItem, share_license_status: "CC BY" }), null);
  assert.equal(asClevelandCandidate({ ...clevelandItem, type: "Print" }), null);
  assert.equal(asClevelandCandidate(clevelandWatercolour)?.id, "cma-159769");
  assert.equal(asClevelandCandidate({ ...clevelandWatercolour, share_license_status: null }), null);
  assert.equal(asClevelandCandidate({ ...clevelandWatercolour, technique: "red chalk" }), null);
  assert.equal(asClevelandCandidate({ ...clevelandWatercolour, images: { web: { url: "https://example.test/a/x_web.jpg" } } }), null);
  assert.equal(asClevelandCandidate({ ...clevelandItem, url: "not a URL" }), null);
  assert.equal(asClevelandCandidate({ ...clevelandItem, url: "https://example.test/art/2014.12" }), null);
  assert.equal(asClevelandCandidate({ ...clevelandItem, images: { web: { url: "https://example.test/a/x_web.jpg" } } }), null);
});

test("The Met must mark a painting public domain and publish it from its image host", () => {
  const match = asMetCandidate(metItem);
  assert.equal(match?.id, "met-436535");
  assert.equal(match?.title, "Wheat Field with Cypresses");
  assert.equal(match?.artist, "Vincent van Gogh");
  assert.equal(match?.creditLine, "Purchase, The Annenberg Foundation Gift, 1993");
  assert.equal(match?.sourceName, "The Metropolitan Museum of Art");
  assert.equal(match?.sourceUrl, "https://www.metmuseum.org/art/collection/search/436535");
  assert.equal(match?.upstreamImage, metItem.primaryImageSmall);
  assert.equal(match?.subject, "landscape");
  // A people-first tag is still a valid candidate; curation, not the adapter,
  // decides that it does not belong in a landscape batch.
  assert.equal(asMetCandidate({ ...metItem, tags: [{ term: "Men" }, { term: "Portraits" }] })?.subject, "people");
  assert.equal(asMetCandidate({ ...metItem, tags: [] })?.subject, "landscape");
  assert.equal(asMetCandidate({ ...metItem, isPublicDomain: false }), null);
  assert.equal(asMetCandidate({ ...metItem, isPublicDomain: undefined }), null);
  assert.equal(asMetCandidate({ ...metItem, classification: "Drawings" }), null);
  assert.equal(asMetCandidate({ ...metItem, objectURL: "https://example.test/436535" }), null);
  assert.equal(asMetCandidate({ ...metItem, primaryImageSmall: "https://images.metmuseum.org/CRDImages/ep/web-large/DP-42549-001.png" }), null);
});

test("a source-qualified id is stable and maps to its adapter", () => {
  assert.equal(paintingId("cma", 171296), "cma-171296");
  assert.equal(paintingId("met", 436535), "met-436535");
  assert.equal(sourceForId("cma-171296")?.sourceName, "The Cleveland Museum of Art");
  assert.equal(sourceForId("met-436535")?.sourceName, "The Metropolitan Museum of Art");
  assert.equal(sourceForId("unknown-1"), null);
});

test("discovery is bounded, deduplicated and merges the configured sources", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = input instanceof URL ? input : new URL(String(input));
    if (url.origin === "https://commons.wikimedia.org") return Response.json({ query: { pages: [] } });
    if (url.origin === "https://data.rijksmuseum.nl") return Response.json({ orderedItems: [] });
    if (url.origin === "https://openaccess-api.clevelandart.org") {
      assert.equal(url.searchParams.get("cc0"), "1");
      if (url.searchParams.get("type") === "Drawing") {
        assert.equal(url.searchParams.get("limit"), "8");
        return Response.json({ data: [clevelandWatercolour, clevelandWatercolour] });
      }
      assert.equal(url.searchParams.get("type"), "Painting");
      assert.equal(url.searchParams.get("limit"), "16");
      return Response.json({ data: [clevelandItem, clevelandItem, { ...clevelandItem, share_license_status: "" }] });
    }
    if (url.pathname.endsWith("/v1.1/search")) {
      assert.equal(url.searchParams.get("isPublicDomain"), "true");
      assert.equal(url.searchParams.get("limit"), "24");
      return Response.json({ total: 2, objectIDs: [436535] });
    }
    if (url.pathname.endsWith("/objects/436535")) return Response.json(metItem);
    throw new Error(`Unexpected source request: ${url.href}`);
  });
  const found = (await collectCandidates("2026-12-09")).map((art) => art.id).sort();
  assert.deepEqual(found.filter((id) => !id.startsWith("nga-") && !id.startsWith("staedel-") && !id.startsWith("petitpalais-") && !id.startsWith("nms-") && !id.startsWith("saam-") && !id.startsWith("tepapa-")), ["cma-159769", "cma-171296", "fng-394177", "fng-500716", "met-436535"]);
  assert.ok(found.includes("tepapa-41318"));
  assert.ok(found.filter((id) => id.startsWith("nga-")).length > 0);
});

test("Cleveland paintings still enter discovery if the drawings page fails", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    if (url.searchParams.get("type") === "Drawing") throw new Error("drawings down");
    return Response.json({ data: [clevelandItem] });
  });
  assert.deepEqual((await cleveland.collect("2026-12-13")).map(({ id }) => id), ["cma-171296"]);
});

test("a one-off seed resolves a single work by its source-qualified id", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = input instanceof URL ? input : new URL(String(input));
    calls.push(url.href);
    if (url.origin === "https://openaccess-api.clevelandart.org") return Response.json({ data: clevelandItem });
    throw new Error(`Unexpected source request: ${url.href}`);
  });
  const found = await fetchCandidate("cma-171296");
  assert.equal(found?.id, "cma-171296");
  assert.equal(await fetchCandidate("nga-1"), null);
  assert.deepEqual(await fetchCandidate("cma-171296"), found);
  assert.deepEqual(calls, [
    "https://openaccess-api.clevelandart.org/api/artworks/171296",
    "https://openaccess-api.clevelandart.org/api/artworks/171296",
  ]);
});

test("image downloads cannot redirect, exceed the byte cap, or fake a JPEG", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (input: string | URL, init: RequestInit) => {
    const url = input instanceof URL ? input : new URL(String(input));
    assert.equal(init.redirect, "error");
    assert.ok(url.pathname.endsWith(".jpg"));
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
      headers: { "content-type": "image/jpeg" },
    });
  });
  assert.equal((await downloadPainting(clevelandItem.images.web.url)).length, 4);
  assert.equal((await downloadPainting(metItem.primaryImageSmall)).length, 4);
  await assert.rejects(() => downloadPainting("https://private.example/a/x_web.jpg"), /Unapproved/);
  assert.equal(fetch.mock.callCount(), 2);
  fetch.mock.mockImplementation(async () => new Response(new Uint8Array(MAX_IMAGE_BYTES + 1), {
    headers: { "content-type": "image/jpeg" },
  }));
  await assert.rejects(() => downloadPainting(clevelandItem.images.web.url), /size limit/);
  fetch.mock.mockImplementation(async () => new Response("nope", {
    headers: { "content-type": "image/jpeg" },
  }));
  await assert.rejects(() => downloadPainting(clevelandItem.images.web.url), /Invalid museum JPEG/);
});
