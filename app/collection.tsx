import { createHash } from "node:crypto";
import type { Painting } from "../lib/paintings";
import { SiteNav } from "./site-nav";
import { SourceFilterBar } from "./source-filter";
import { Gallery } from "./gallery";
import { galleryPage } from "../lib/gallery-page";
import { previewGalleryOrder, previewGallerySeed } from "../lib/preview-gallery-order";
import type { GalleryQuery } from "../lib/gallery-filter";

// The masthead, collection grid and viewer are shared by the gallery home and by
// each painting's own URL, so a direct link renders the same page as a click.
export function Collection({
  paintings,
  unavailable = false,
  queried,
  selected,
}: {
  paintings: Painting[];
  unavailable?: boolean;
  queried?: GalleryQuery;
  selected?: Painting;
}) {
  const seed = previewGallerySeed();
  const ordered = previewGalleryOrder(paintings, seed);
  const page = galleryPage(ordered, queried);
  const identity = createHash("sha256")
    .update(JSON.stringify([page.filters, ordered.map(({ id, artist, date }) => [id, artist, date])]))
    .digest("base64url");
  return (
    <main>
      <div className="shell collection-page">
      <SiteNav />
      <section id="collection" className="collection" aria-labelledby="collection-title">
        <div className="collection-heading">
          <h1 id="collection-title">Toiles Collection</h1>
          {paintings.length > 0 && <SourceFilterBar facets={page.facets} filters={page.filters} allCounts={page.allCounts} />}
        </div>
        {seed && paintings.length > 0 && <p className="painting-meta">Preview snapshot · shuffled daily</p>}
        {paintings.length > 0 ? (
          <Gallery key={`${identity}:${selected?.id ?? ""}`} identity={identity} page={page} seed={seed} selectedPainting={selected} />
        ) : (
          <div className="empty">
            <p className="empty-title">{unavailable ? "The collection is unavailable." : "Nothing on the walls yet."}</p>
            <p>{unavailable ? "Please try again in a moment." : "The first paintings will appear here after the next discovery run."}</p>
          </div>
        )}
      </section>

      </div>
    </main>
  );
}
