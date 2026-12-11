import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fixturePaintings } from "../data/paintings";
import { dailyPainting } from "./home-editorial";
import { artworkUrl, type Painting } from "./paintings";
import { artworkShareImage, galleryShareMetadata, paintingShareMetadata, TOILES_ORIGIN } from "./share-metadata";

const fixture = fixturePaintings[0];
const preferred: Painting = {
  ...fixture,
  id: "nga-199285",
  title: "A landscape on view",
  sourceName: "National Gallery of Art (Washington)",
  imageRevision: "a".repeat(64),
  imageUrl: artworkUrl("nga-199285", "a".repeat(64)),
};

test("a painting has an unfiltered production canonical and a versioned, optimized artwork card", () => {
  const metadata = paintingShareMetadata(preferred);
  const page = `${TOILES_ORIGIN}/paintings/nga-199285`;
  assert.equal(metadata.alternates?.canonical, page);
  assert.equal(metadata.openGraph?.url, page);
  assert.equal(metadata.openGraph?.title, "A landscape on view — Toiles");
  assert.equal(metadata.openGraph?.description, "Thomas Gainsborough · c. 1782–1783 · National Gallery of Art (Washington). CC0.");
  assert.equal(metadata.twitter?.card, "summary_large_image");
  const image = artworkShareImage(preferred);
  assert.ok(image);
  assert.deepEqual(metadata.openGraph?.images, [image]);
  assert.deepEqual(metadata.twitter?.images, [image]);
  const url = new URL(image.url);
  assert.equal(url.origin, TOILES_ORIGIN);
  assert.equal(url.pathname, `/api/share/work-v1/${preferred.id}/${preferred.imageRevision}`);
  assert.equal(url.search, "");
  assert.equal(image.alt, preferred.title);
});

test("gallery cards use the daily chooser and preserve approved sample fallbacks", () => {
  const primary = galleryShareMetadata([preferred]);
  assert.equal(primary.alternates?.canonical, `${TOILES_ORIGIN}/`);
  assert.deepEqual(primary.openGraph?.images, [artworkShareImage(preferred, "daily-v1")]);
  const now = new Date("2026-12-11T12:00Z");
  const mixed = [fixture, preferred];
  assert.deepEqual(galleryShareMetadata(mixed, now).openGraph?.images, [artworkShareImage(dailyPainting(mixed, now)!, "daily-v1")]);
  const fallback = galleryShareMetadata([fixture]);
  assert.deepEqual(fallback.openGraph?.images, [{ url: fixture.imageUrl, alt: fixture.title }]);
  assert.equal(galleryShareMetadata([]).twitter?.card, "summary");
  assert.equal(galleryShareMetadata([]).openGraph?.images, undefined);
});

test("sample cards use approved museum URLs, and retired or unapproved artwork is not used", () => {
  assert.deepEqual(artworkShareImage(fixture), { url: fixture.imageUrl, alt: fixture.title });
  assert.equal(artworkShareImage({ ...fixture, imageUrl: "https://example.com/image.jpg" }), undefined);
  const retired = { ...fixture, id: "cma-147016", imageUrl: artworkUrl("cma-147016") };
  assert.equal(artworkShareImage(retired), undefined);
  assert.equal(galleryShareMetadata([retired]).openGraph?.images, undefined);
  const anonymous = paintingShareMetadata({ ...fixture, artist: null, date: null });
  assert.equal(anonymous.description, "The Cleveland Museum of Art. CC0.");
});
