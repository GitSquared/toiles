import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_FILTERS, filterGallery, filterHref, galleryParams, galleryQuery, paintingHref, painterIdOf } from "./gallery-filter";
import { galleryPage } from "./gallery-page";
import { periodsOf, periodName } from "./gallery-period";

const sample = [
  { id: "cma-1", sourceName: "Cleveland", artist: "Claude Monet", date: "circa 1890" },
  { id: "cma-2", sourceName: "Cleveland", artist: "Claude Monet", date: "1899–1903" },
  { id: "met-3", sourceName: "The Met", artist: "Claude Monet", date: "1905" },
  { id: "met-4", sourceName: "The Met", artist: "Auguste Renoir", date: "1871" },
  { id: "met-5", sourceName: "The Met", artist: null, date: null },
];

test("interprets century labels, approximate dates and ranges without assigning unknown periods", () => {
  assert.deepEqual(periodsOf("ca. 1885"), ["19"]);
  assert.deepEqual(periodsOf("late 1700s"), ["18"]);
  assert.deepEqual(periodsOf("1700"), ["17"]);
  assert.deepEqual(periodsOf("1701"), ["18"]);
  assert.deepEqual(periodsOf("c. 1698–02"), ["17", "18"]);
  assert.deepEqual(periodsOf("1899–1903"), ["19", "20"]);
  assert.deepEqual(periodsOf("XVIIe–XVIIIe siècle"), ["17", "18"]);
  assert.deepEqual(periodsOf("18th century"), ["18"]);
  assert.deepEqual(periodsOf("early 19th-century"), ["19"]);
  assert.deepEqual(periodsOf("not dated"), ["undated"]);
  assert.deepEqual(periodsOf("1200 BCE"), ["undated"]);
  assert.deepEqual(periodsOf("1500–2000"), ["undated"]);
  assert.equal(periodName("21"), "21st century");
  assert.equal(periodName("11"), "11th century");
});

test("intersects all three dimensions and gives counts conditioned on the other two", () => {
  const { matching, facets, allCounts } = filterGallery(sample, {
    source: "cma", painter: "claude monet", period: "20",
  });
  assert.deepEqual(matching.map(({ id }) => id), ["cma-2"]);
  assert.deepEqual(allCounts, { source: 2, painter: 1, period: 2 });
  assert.deepEqual(facets.source.map(({ name, count }) => [name, count]), [["Cleveland", 1], ["The Met", 1]]);
  assert.deepEqual(facets.painter.map(({ id, count }) => [id, count]), [["auguste renoir", 0], ["claude monet", 1], ["~unknown", 0]]);
  assert.deepEqual(facets.period.map(({ id, count }) => [id, count]), [["19", 2], ["20", 1], ["undated", 0]]);
});

test("known empty combinations are honest, invalid dimensions are ignored independently", () => {
  assert.deepEqual(filterGallery(sample, { source: "cma", painter: "auguste renoir" }).matching, []);
  assert.deepEqual(filterGallery(sample, { source: "not-a-gallery", painter: "claude monet", period: "999" }).matching.map(({ id }) => id), ["cma-1", "cma-2", "met-3"]);
  assert.deepEqual(filterGallery(sample, { painter: "~unknown", period: "undated" }).matching.map(({ id }) => id), ["met-5"]);
});

test("filter query strings round-trip, compose and preserve accents on artwork links", () => {
  const filters = { source: "cma", painter: painterIdOf("Élisabeth  Vigée-Lebrun"), period: "18" };
  assert.deepEqual(galleryQuery(galleryParams(filters)), filters);
  assert.equal(paintingHref("cma-42", filters), "/paintings/cma-42?source=cma&painter=%C3%A9lisabeth+vig%C3%A9e+lebrun&period=18");
  assert.equal(filterHref(DEFAULT_FILTERS), "/collection");
  assert.equal(painterIdOf("  EC\u0327  "), "eç");
  assert.equal(painterIdOf("Anonymous"), "~unknown");
  assert.deepEqual(galleryQuery(new URLSearchParams("source=cma&painter=a&painter=b&period=18")), { source: "cma", period: "18" });
});

test("a deep combined filter stays scoped through later pages or rejects a wrong cursor", () => {
  const items = Array.from({ length: 30 }, (_, i) => ({
    ...sample[i % 3]!, id: `${i % 3 === 2 ? "met" : "cma"}-${i + 1}`,
  }));
  const filters = { source: "cma", painter: "claude monet", period: "19" };
  const page = galleryPage(items, filters);
  assert.equal(page.total, 20);
  assert.ok(page.next);
  assert.equal(galleryPage(items, { ...filters, source: "met" }, page.next), null);
  const next = galleryPage(items, filters, page.next);
  assert.equal(next?.items.length, 8);
  assert.equal(next?.next, null);
});

test("the same named painter groups across museum lifespan and hyphen conventions", () => {
  const from = [
    { ...sample[0]!, artist: "Charles François Daubigny (French, 1817–1878)" },
    { ...sample[2]!, artist: "Charles-François Daubigny" },
    { ...sample[3]!, artist: "Attributed to Charles-François Daubigny" },
  ];
  const result = filterGallery(from, { painter: painterIdOf(from[1]!.artist) });
  assert.deepEqual(result.matching.map(({ id }) => id), ["cma-1", "met-3"]);
  assert.equal(result.facets.painter.find(({ id }) => id === result.filters.painter)?.name, "Charles François Daubigny");
  assert.notEqual(painterIdOf("Claude Monet (workshop)"), painterIdOf("Claude Monet"));
});
