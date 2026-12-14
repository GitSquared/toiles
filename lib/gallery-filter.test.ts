import assert from "node:assert/strict";
import { test } from "node:test";
import { fixturePaintings } from "../data/paintings";
import {
  ALL_SOURCES,
  activeSource,
  filterHref,
  filterPaintings,
  paintingHref,
  sourceFacets,
  sourceIdOf,
  type FilterablePainting,
} from "./gallery-filter";
import { museumInitials } from "./museum-marks";

// Two sources stand in for a catalog the app only has one of today, so the
// filter is exercised the way it will behave once a second museum is collected.
const twoSources: FilterablePainting[] = [
  { id: "cma-152006", sourceName: "The Cleveland Museum of Art" },
  { id: "cma-141639", sourceName: "The Cleveland Museum of Art" },
  { id: "met-436535", sourceName: "The Metropolitan Museum of Art" },
];

test("source ids come from the painting id, not from catalog order", () => {
  assert.equal(sourceIdOf({ id: "cma-152006", sourceName: "Ignored" }), "cma");
  assert.equal(sourceIdOf({ id: "met-436535", sourceName: "Ignored" }), "met");
});

test("each museum in the catalog gets one facet with its count", () => {
  const facets = sourceFacets(twoSources);
  assert.deepEqual(
    facets.map((facet) => ({ id: facet.id, name: facet.name, count: facet.count })),
    [
      { id: "cma", name: "The Cleveland Museum of Art", count: 2 },
      { id: "met", name: "The Metropolitan Museum of Art", count: 1 },
    ],
  );
});

test("filtering narrows to one source and clearing shows every source", () => {
  assert.deepEqual(filterPaintings(twoSources, "met").map((art) => art.id), ["met-436535"]);
  assert.deepEqual(filterPaintings(twoSources, "cma").map((art) => art.id), ["cma-152006", "cma-141639"]);
  assert.equal(filterPaintings(twoSources, ALL_SOURCES).length, twoSources.length);
  // A source with nothing in the catalog yields the empty state.
  assert.deepEqual(filterPaintings(twoSources, "nga"), []);
});

// The app has a single-source sample today and must keep working that way.
test("the one-source sample still produces a usable filter", () => {
  const facets = sourceFacets(fixturePaintings);
  assert.equal(facets.length, 1);
  assert.equal(facets[0]!.id, "cma");
  assert.equal(facets[0]!.count, fixturePaintings.length);
  assert.equal(filterPaintings(fixturePaintings, "cma").length, fixturePaintings.length);
  assert.equal(filterPaintings(fixturePaintings, ALL_SOURCES).length, fixturePaintings.length);
});

test("a stale, unknown or absent query value falls back to all sources", () => {
  const facets = sourceFacets(twoSources);
  assert.equal(activeSource("met", facets), "met");
  assert.equal(activeSource(ALL_SOURCES, facets), ALL_SOURCES);
  assert.equal(activeSource(null, facets), ALL_SOURCES);
  assert.equal(activeSource("nga", facets), ALL_SOURCES);
});

test("clicking through keeps the painting URL usable on its own", () => {
  // The plain detail URL has no filter and must stand alone.
  assert.equal(paintingHref("cma-152006", ALL_SOURCES), "/paintings/cma-152006");
  // An active filter travels with the link, but only after the painting id.
  assert.equal(paintingHref("met-436535", "met"), "/paintings/met-436535?source=met");
  assert.equal(filterHref(ALL_SOURCES), "/collection");
  assert.equal(filterHref("cma"), "/collection?source=cma");
});

test("a museum mark falls back to readable initials", () => {
  assert.equal(museumInitials("The Cleveland Museum of Art"), "CMA");
  assert.equal(museumInitials("The Metropolitan Museum of Art"), "MMA");
  assert.equal(museumInitials("Musée d'Orsay"), "MO");
  assert.equal(museumInitials(""), "?");
});
