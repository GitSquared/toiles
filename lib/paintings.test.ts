import assert from "node:assert/strict";
import { test } from "node:test";
import { fixturePaintings } from "../data/paintings";
import { asCandidate, collectCandidates, downloadPainting } from "./museum";
import { MAX_IMAGE_BYTES, metadataSchema, museumImageUrl } from "./paintings";

const item = {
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

test("source must explicitly offer a painting and its image as CC0", () => {
  const match = asCandidate(item);
  assert.equal(match?.id, "cma-171296");
  assert.equal(match?.artist, "Robert S. Duncanson");
  assert.equal(match?.creditLine, "Sundry Purchase Fund");
  assert.equal(match?.width, 900);
  assert.equal(asCandidate({ ...item, share_license_status: null }), null);
  assert.equal(asCandidate({ ...item, share_license_status: "CC BY" }), null);
  assert.equal(asCandidate({ ...item, type: "Print" }), null);
  assert.equal(asCandidate({ ...item, url: "not a URL" }), null);
  assert.equal(asCandidate({ ...item, url: "https://example.test/art/2014.12" }), null);
  assert.equal(asCandidate({ ...item, images: { web: { url: "https://example.test/a/x_web.jpg" } } }), null);
});

test("fixture metadata and public image links satisfy the same source guards", () => {
  for (const painting of fixturePaintings) {
    assert.equal(metadataSchema.safeParse(painting).success, true);
    assert.equal(museumImageUrl(painting.imageUrl), true);
  }
  assert.equal(museumImageUrl("https://openaccess-cdn.clevelandart.org@elsewhere.test/a/x_web.jpg"), false);
  assert.equal(museumImageUrl("https://openaccess-cdn.clevelandart.org/a/x_web.jpg?next=https://elsewhere.test"), false);
});

test("the sample keeps an atmosphere subject and drops the figure-in-a-landscape scene", () => {
  assert.equal(fixturePaintings.some((painting) => painting.id === "cma-147016"), false);
  const twilight = fixturePaintings.find((painting) => painting.id === "cma-141639");
  assert.equal(twilight?.title, "Twilight in the Wilderness");
  assert.equal(twilight?.artist, "Frederic Edwin Church");
  assert.equal(twilight?.creditLine, "Mr. and Mrs. William H. Marlatt Fund");
  assert.equal(twilight?.sourceUrl, "https://clevelandart.org/art/1965.233");
  assert.equal(twilight?.imageUrl, "https://openaccess-cdn.clevelandart.org/1965.233/1965.233_web.jpg");
});

test("discovery is bounded, deduplicated and rejects unsafe records", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: URL, init: RequestInit) => {
    assert.equal(input.origin, "https://openaccess-api.clevelandart.org");
    assert.equal(input.searchParams.get("cc0"), "1");
    assert.equal(input.searchParams.get("limit"), "24");
    assert.equal(init.redirect, "error");
    return Response.json({ data: [item, item, { ...item, share_license_status: "" }] });
  });
  assert.deepEqual((await collectCandidates("2026-12-09")).map((art) => art.id), ["cma-171296"]);
});

test("image downloads cannot redirect, exceed the byte cap, or fake a JPEG", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (_input: string, init: RequestInit) => {
    assert.equal(init.redirect, "error");
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
      headers: { "content-type": "image/jpeg" },
    });
  });
  assert.equal((await downloadPainting(item.images.web.url)).length, 4);
  await assert.rejects(() => downloadPainting("https://private.example/a/x_web.jpg"), /Unapproved/);
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async () => new Response(new Uint8Array(MAX_IMAGE_BYTES + 1), {
    headers: { "content-type": "image/jpeg" },
  }));
  await assert.rejects(() => downloadPainting(item.images.web.url), /size limit/);
  fetch.mock.mockImplementation(async () => new Response("nope", {
    headers: { "content-type": "image/jpeg" },
  }));
  await assert.rejects(() => downloadPainting(item.images.web.url), /Invalid museum JPEG/);
});
