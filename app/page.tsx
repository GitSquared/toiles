import Image from "next/image";
import Link from "next/link";
import { cache } from "react";
import { readCatalogState } from "../lib/catalog";
import { dailyPainting } from "../lib/home-editorial";
import { previewRailImage, readPreviewCuratorDrop } from "../lib/preview-curator-drop";
import { MUSEUM_MARKS } from "../lib/museum-marks";
import { artworkUrl } from "../lib/paintings";
import { galleryShareMetadata } from "../lib/share-metadata";
import { CuratorShelf, DailyHero } from "./daily-hero";
import { DEFAULT_FILTERS, filterHref, type GalleryQuery } from "../lib/gallery-filter";
import { galleryPage } from "../lib/gallery-page";
import { TrameMark } from "./trame-mark";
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
  const teaser = page.items.slice(0, 9);
  const publishedExtras = (previewDrop?.paintings ?? [])
    .filter(({ id }) => !teaser.some((painting) => painting.id === id))
    .slice(0, 9 - teaser.length);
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
            {museums.map(({ iconPath }, index) => {
              const radius = index % 2 === 0 ? 23 : 38;
              const angle = index * Math.PI / 6 - Math.PI / 2;
              return <Image key={iconPath} src={iconPath} alt="" width={48} height={48} unoptimized className="curator-museum"
                style={{ left: `${50 + radius * Math.cos(angle)}%`, top: `${50 + radius * Math.sin(angle)}%` }} />;
            })}
          </div>
          <TrameMark className="curator-frame" curator />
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
            {teaser.map((painting) => <li key={painting.id}>
              <Link href={`/paintings/${painting.id}`} className="painting" prefetch={false}>
                <span className="painting-frame"><Image src={painting.imageUrl} fill alt="" sizes="(max-width: 34rem) 90vw, (max-width: 55rem) 45vw, 30vw" unoptimized={painting.imageUrl !== artworkUrl(painting.id, painting.imageRevision)} /></span>
                <span className="painting-info"><span className="painting-title">{painting.title}</span></span>
              </Link>
            </li>)}
            {publishedExtras.map((painting) => <li key={painting.id}>
              <a href={painting.href} className="painting">
                <span className="painting-frame"><img src={previewRailImage(painting, 768)} loading="lazy" decoding="async" alt="" /></span>
                <span className="painting-info"><span className="painting-title">{painting.title}</span></span>
              </a>
            </li>)}
          </ul>
          <div className="home-teaser-cta"><a href="/collection">See the full collection <span aria-hidden="true">↗</span></a></div>
        </div>
      </section>}
    </div>
  </main>;
}
