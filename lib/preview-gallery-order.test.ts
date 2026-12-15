import assert from "node:assert/strict";
import { test } from "node:test";
import { galleryPage, type GalleryPage } from "./gallery-page";
import { previewGalleryOrder, previewGallerySeed } from "./preview-gallery-order";

test("Paris daily shuffle stays stable and pagination visits every painting once", () => {
  const fixture = Array.from({ length: 125 }, (_, i) => ({
    id: `${i % 2 ? "met" : "cma"}-${i}`, sourceName: i % 2 ? "Met" : "Cleveland",
  }));
  const time = new Date("2026-12-15T23:59:00Z");
  const day = previewGallerySeed("preview", time)!;
  assert.equal(day, "2026-12-16");
  assert.equal(previewGallerySeed("production", time), day);
  assert.equal(previewGallerySeed("development", time), undefined);
  const order = previewGalleryOrder(fixture, day);
  assert.notDeepEqual(order, fixture);
  assert.deepEqual(order, previewGalleryOrder(fixture, day));
  assert.notDeepEqual(order, previewGalleryOrder(fixture, "2026-12-17"));
  for (const q of [{}, { source: "met" }]) {
    const first = galleryPage(order, q);
    const joined = [...first.items];
    let cursor = first.next;
    while (cursor) {
      const next: GalleryPage<(typeof fixture)[number]> | null = galleryPage(previewGalleryOrder(fixture, day), q, cursor);
      assert.ok(next);
      joined.push(...next.items);
      cursor = next.next;
    }
    const expected = q.source ? order.filter(({ id }) => id.startsWith("met-")) : order;
    assert.deepEqual(joined, expected);
    assert.equal(new Set(joined.map(({ id }) => id)).size, expected.length);
  }
});

test("snapshot points only to public artwork and paginates without omissions", async () => {
  const { default: snapshot } = await import("../data/preview-gallery-snapshot.json");
  assert.ok(snapshot.length > 100 && snapshot.length <= 900);
  for (const work of snapshot) {
    const url = new URL(work.imageUrl);
    assert.equal(url.origin, "https://toiles.gaby.dev");
    assert.equal(url.pathname, `/api/art/${work.id}${work.imageRevision ? `/${work.imageRevision}` : ""}`);
    assert.equal(url.search + url.hash, "");
  }
  const order = previewGalleryOrder(snapshot, "2026-12-15");
  const joined = [...galleryPage(order).items];
  let cursor = galleryPage(order).next;
  while (cursor) {
    const slice: GalleryPage<(typeof snapshot)[number]> | null = galleryPage(order, {}, cursor);
    assert.ok(slice);
    joined.push(...slice.items);
    cursor = slice.next;
  }
  assert.equal(new Set(joined.map(({ id }) => id)).size, snapshot.length);
  assert.deepEqual(joined, order);
});
