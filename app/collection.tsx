import { createHash } from "node:crypto";
import type { Painting } from "../lib/paintings";
import { dailyPainting, type CuratorDrop } from "../lib/home-editorial";
import { CuratorShelf, DailyHero } from "./daily-hero";
import { Gallery } from "./gallery";
import { galleryPage } from "../lib/gallery-page";
import type { GalleryQuery } from "../lib/gallery-filter";

// The masthead, collection grid and viewer are shared by the gallery home and by
// each painting's own URL, so a direct link renders the same page as a click.
export function Collection({
  paintings,
  unavailable = false,
  queried,
  selected,
  drop,
}: {
  paintings: Painting[];
  unavailable?: boolean;
  queried?: GalleryQuery;
  selected?: Painting;
  drop?: CuratorDrop;
}) {
  const page = galleryPage(paintings, queried);
  const identity = createHash("sha256")
    .update(JSON.stringify([page.filters, paintings.map(({ id, artist, date }) => [id, artist, date])]))
    .digest("base64url");
  return (
    <main>
      <DailyHero painting={dailyPainting(paintings)} filters={page.filters} selected={!!selected} />
      <div className="shell">
      <CuratorShelf drop={drop} filters={page.filters} />
      <section id="collection" className="collection" aria-labelledby="collection-title">
        <div className="section-rule">
          <h2 className="eyebrow" id="collection-title">The collection</h2>
          {paintings.length > 0 && <p className="eyebrow collection-count">{page.total} {page.total === 1 ? "painting" : "paintings"}</p>}
        </div>
        {paintings.length > 0 ? (
          <Gallery key={`${identity}:${selected?.id ?? ""}`} identity={identity} page={page} selectedPainting={selected} />
        ) : (
          <div className="empty">
            <p className="empty-title">{unavailable ? "The collection is unavailable." : "Nothing on the walls yet."}</p>
            <p>{unavailable ? "Please try again in a moment." : "The first paintings will appear here after the next discovery run."}</p>
          </div>
        )}
      </section>

      <footer className="footer">
        <span>Toiles</span>
        <span>Source and credit accompany every painting.</span>
      </footer>
      </div>
    </main>
  );
}
