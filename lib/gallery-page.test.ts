import assert from "node:assert/strict";
import test from "node:test";
import { galleryPage, GALLERY_PAGE_SIZE } from "./gallery-page";

const catalog = Array.from({ length: 28 }, (_, index) => {
  const cma = index % 2 === 0;
  return { id: `${cma ? "cma" : "met"}-${index + 1}`, sourceName: cma ? "Cleveland" : "The Met" };
});

test("loads a bounded first page and walks the full collection without duplicates", () => {
  const first = galleryPage(catalog, undefined);
  assert.equal(first.items.length, GALLERY_PAGE_SIZE);
  assert.equal(first.total, 28);
  assert.deepEqual(first.facets.source.map(({ count }) => count), [14, 14]);
  assert.ok(first.next);
  const second = galleryPage(catalog, first.filters, first.next);
  assert.ok(second?.next);
  const last = galleryPage(catalog, second.filters, second.next);
  assert.ok(last);
  assert.equal(last.next, null);
  assert.deepEqual([...first.items, ...second.items, ...last.items], catalog);
});

test("filters before slicing and keeps counts for every museum", () => {
  const cma = galleryPage(catalog, { source: "cma" });
  assert.equal(cma.total, 14);
  assert.equal(cma.allCounts.source, 28);
  assert.ok(cma.next);
  const remaining = galleryPage(catalog, { source: "cma" }, cma.next);
  assert.deepEqual(remaining?.items.map(({ id }) => id), ["cma-25", "cma-27"]);
  assert.equal(remaining?.next, null);
  assert.equal(galleryPage(catalog, { source: "met" }, cma.next), null);
  assert.equal(galleryPage(catalog, { source: "old-museum" }).filters.source, "all");
});

test("new prepended works do not shift an existing cursor, and removed cursors fail cleanly", () => {
  const first = galleryPage(catalog, {});
  assert.ok(first.next);
  const next = galleryPage([{ id: "cma-99", sourceName: "Cleveland" }, ...catalog], {}, first.next);
  assert.deepEqual(next?.items, catalog.slice(GALLERY_PAGE_SIZE, GALLERY_PAGE_SIZE * 2));
  assert.equal(galleryPage(catalog.filter(({ id }) => id !== first.next), {}, first.next), null);
  assert.equal(galleryPage([], undefined).next, null);
});

test("the entire 900-work collection can be traversed without inflating page size", () => {
  const large = Array.from({ length: 900 }, (_, index) => ({
    id: `cma-${index + 1}`, sourceName: "Cleveland",
  }));
  let page = galleryPage(large, undefined);
  const loaded = [...page.items];
  while (page.next) {
    const next = galleryPage(large, page.filters, page.next);
    assert.ok(next);
    assert.ok(next.items.length <= GALLERY_PAGE_SIZE);
    loaded.push(...next.items);
    page = next;
  }
  assert.deepEqual(loaded, large);
});
