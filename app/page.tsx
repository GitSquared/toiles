import Image from "next/image";
import Link from "next/link";
import { cache } from "react";
import { readCatalogState } from "../lib/catalog";
import { dailyPainting } from "../lib/home-editorial";
import { readPreviewCuratorDrop } from "../lib/preview-curator-drop";
import { MUSEUM_MARKS } from "../lib/museum-marks";
import { artworkUrl } from "../lib/paintings";
import { galleryShareMetadata } from "../lib/share-metadata";
import { CuratorShelf, DailyHero } from "./daily-hero";
import { DEFAULT_FILTERS, filterHref, type GalleryQuery } from "../lib/gallery-filter";
import { galleryPage } from "../lib/gallery-page";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
const loadCatalog = cache(readCatalogState);

export async function generateMetadata() {
  const { paintings } = await loadCatalog();
  return galleryShareMetadata(paintings);
}

export default async function HomePage({ searchParams }: { searchParams: Promise<GalleryQuery> }) {
  const [{ paintings, drop }, query, previewDrop] = await Promise.all([
    loadCatalog(), searchParams, readPreviewCuratorDrop(),
  ]);
  const page = galleryPage(paintings, query);
  if (query.source || query.painter || query.period) redirect(filterHref(page.filters));
  const museums = [
    MUSEUM_MARKS.nms, MUSEUM_MARKS.tepapa, MUSEUM_MARKS.cma, MUSEUM_MARKS.wellcome,
    MUSEUM_MARKS.ycba, MUSEUM_MARKS.met, MUSEUM_MARKS.smk, MUSEUM_MARKS.staedel,
    MUSEUM_MARKS.nga, MUSEUM_MARKS.rijks, MUSEUM_MARKS.petitpalais, MUSEUM_MARKS.saam,
  ];
  return <main>
    <DailyHero painting={dailyPainting(paintings)} />
    <div className="shell home-shell">
      <section id="about" className="home-about" aria-labelledby="about-title">
        <div className="curator-illustration" aria-hidden="true">
          <div className="curator-museum-grid">
            {museums.map(({ iconPath }) => <Image key={iconPath} src={iconPath} alt="" width={48} height={48} unoptimized className="curator-museum" />)}
          </div>
          <svg className="curator-frame" width="288" height="288" viewBox="0 0 288 288" fill="none">
            <path d="M36 36h216v216H36z" stroke="currentColor" strokeOpacity=".67" />
            <path d="M42 42h204v204H42z" stroke="currentColor" strokeOpacity=".35" />
            <g transform="translate(0 51)">
              <path d="M111 115V80a33 33 0 0 1 66 0v35H111Z" stroke="currentColor" strokeWidth="2"/>
              <path d="m112 100 19-17 15 13 13-9 17 13M144 116v22m-9-9h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <circle cx="158" cy="73" r="4" fill="currentColor" />
            </g>
          </svg>
        </div>
        <div>
          <h2 id="about-title">An open window onto art</h2>
          <p>Toiles collects atmospheric paintings from open-access museum collections and brings them to your desktop. There’s a different painting on the wall every day. Each week, the Curator looks through museum archives for landscapes worth living with.</p>
        </div>
      </section>
      <CuratorShelf drop={drop} previewDrop={previewDrop} previewPaintings={process.env.VERCEL_ENV === "preview" ? paintings.slice(0, 5) : undefined} filters={DEFAULT_FILTERS} />
      {paintings.length > 0 && <section className="home-collection" aria-labelledby="collection-teaser-title">
        <h2 id="collection-teaser-title">From the collection</h2>
        <div className="home-teaser">
          <ul className="grid home-teaser-grid">
            {page.items.slice(0, 9).map((painting) => <li key={painting.id}>
              <Link href={`/paintings/${painting.id}`} className="painting" prefetch={false}>
                <span className="painting-frame"><Image src={painting.imageUrl} fill alt="" sizes="(max-width: 34rem) 90vw, (max-width: 55rem) 45vw, 30vw" unoptimized={painting.imageUrl !== artworkUrl(painting.id, painting.imageRevision)} /></span>
                <span className="painting-info"><span className="painting-title">{painting.title}</span></span>
              </Link>
            </li>)}
          </ul>
          <div className="home-teaser-cta"><a href="/collection">See the full collection <span aria-hidden="true">↗</span></a></div>
        </div>
      </section>}
    </div>
  </main>;
}
