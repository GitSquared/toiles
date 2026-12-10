import assert from "node:assert/strict";
import { test } from "node:test";
import { fixturePaintings } from "../data/paintings";
import { MAX_BATCH, MAX_PAINTINGS, candidateSchema, metadataSchema } from "./paintings";
import { SOURCES } from "./sources/source";

test("fixture metadata and public image links satisfy the same source guards", () => {
  for (const painting of fixturePaintings) {
    assert.equal(metadataSchema.safeParse(painting).success, true);
    assert.equal(SOURCES.cma.imageUrl(painting.imageUrl), true);
  }
  const image = "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg";
  assert.equal(SOURCES.cma.imageUrl(image), true);
  assert.equal(SOURCES.cma.imageUrl("https://openaccess-cdn.clevelandart.org@elsewhere.test/a/x_web.jpg"), false);
  assert.equal(SOURCES.cma.imageUrl("https://openaccess-cdn.clevelandart.org/a/x_web.jpg?next=https://elsewhere.test"), false);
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

test("a work's source name, link and image must agree with its id", () => {
  const cleveland = {
    id: "cma-171296",
    title: "Vale of Kashmir",
    artist: "Robert S. Duncanson",
    date: "1867",
    sourceName: "The Cleveland Museum of Art",
    sourceUrl: "https://clevelandart.org/art/2014.12",
    creditLine: "Sundry Purchase Fund",
    license: "CC0" as const,
    width: 900,
    height: 492,
  };
  assert.equal(metadataSchema.safeParse(cleveland).success, true);
  assert.equal(metadataSchema.safeParse({ ...cleveland, sourceName: "The Metropolitan Museum of Art" }).success, false);
  assert.equal(metadataSchema.safeParse({ ...cleveland, sourceUrl: "https://example.test/art/2014.12" }).success, false);

  const met = {
    ...cleveland,
    id: "met-436535",
    sourceName: "The Metropolitan Museum of Art",
    sourceUrl: "https://www.metmuseum.org/art/collection/search/436535",
  };
  assert.equal(metadataSchema.safeParse(met).success, true);
  assert.equal(metadataSchema.safeParse({ ...met, sourceUrl: "https://www.metmuseum.org/art/collection/search/x" }).success, false);
  assert.equal(metadataSchema.safeParse({ ...cleveland, id: "unknown-1" }).success, false);
});

test("a candidate's image must come from its own source, and palette is an image-derived label", () => {
  const candidate = {
    id: "met-436535",
    title: "Wheat Field with Cypresses",
    artist: "Vincent van Gogh",
    date: "1889",
    sourceName: "The Metropolitan Museum of Art",
    sourceUrl: "https://www.metmuseum.org/art/collection/search/436535",
    creditLine: "Purchase, The Annenberg Foundation Gift, 1993",
    license: "CC0" as const,
    width: null,
    height: null,
    upstreamImage: "https://images.metmuseum.org/CRDImages/ep/web-large/DP-42549-001.jpg",
  };
  assert.equal(candidateSchema.safeParse(candidate).success, true);
  assert.equal(candidateSchema.safeParse({ ...candidate, upstreamImage: "https://openaccess-cdn.clevelandart.org/2014.12/2014.12_web.jpg" }).success, false);
  assert.equal(candidateSchema.safeParse({ ...candidate, palette: "light" }).success, true);
  assert.equal(candidateSchema.safeParse({ ...candidate, palette: "bright" }).success, false);
});

test("the catalog has a 900-work ceiling and keeps the 15-work batch cap", () => {
  assert.equal(MAX_PAINTINGS, 900);
  assert.equal(MAX_BATCH, 15);
});
