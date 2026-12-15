import Image from "next/image";
import Link from "next/link";
import { artworkUrl, type Painting } from "../lib/paintings";
import { DEFAULT_FILTERS, paintingHref, type GalleryFilters } from "../lib/gallery-filter";
import { blurPlaceholder } from "../lib/painting-blurhash";
import { isoWeekLabel, type CuratorDrop } from "../lib/home-editorial";
import { previewRailImage, matchingPublishedPainting, type PreviewCuratorDrop } from "../lib/preview-curator-drop";

import { PaintingCard } from "./painting-card";
import { CuratorRail } from "./curator-rail";
import { SiteNav } from "./site-nav";

export function DailyHero({ painting, filters, selected = false }: { painting?: Painting; filters?: GalleryFilters; selected?: boolean }) {
  const placeholder = blurPlaceholder(painting?.blurHash);
  const fromCatalog = painting?.imageUrl === artworkUrl(painting?.id ?? "", painting?.imageRevision);
  return (
    <header id="today" className="daily-hero">
      {painting && <Image
        className="daily-hero-image"
        src={painting.imageUrl}
        unoptimized={!fromCatalog}
        alt=""
        fill
        sizes="100vw"
        placeholder={placeholder ? "blur" : "empty"}
        blurDataURL={placeholder}
        loading={selected ? "lazy" : "eager"}
        fetchPriority={selected ? "low" : "high"}
      />}
      <div className="daily-hero-soft" aria-hidden="true" />
      <div className="daily-hero-focus" aria-hidden="true" />
      <div className="daily-hero-tint" aria-hidden="true" />
      <div className="daily-hero-shell">
        <SiteNav home />
        <div className="daily-hero-copy">
          <h1>Curated art<br />every day</h1>
          <p className="daily-hero-lede">Toiles curates atmospheric art for your desktop wallpaper</p>
          <button type="button" className="today-view" aria-disabled="true" title="Coming soon">
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />
            </svg>
            Download menu bar app
          </button>
        </div>
        {painting && <Link className="daily-hero-credit" href={paintingHref(painting.id, filters ?? DEFAULT_FILTERS)} scroll={false}>
          <div className="daily-hero-credit-title"><span>Toile of the day:</span> <cite>{painting.title}</cite></div>
          <p>{[painting.artist, painting.date, painting.sourceName].filter(Boolean).join(" · ")}</p>
        </Link>}
      </div>
    </header>
  );
}

export function CuratorShelf({ drop, previewDrop, previewPaintings, filters }: {
  drop?: CuratorDrop; previewDrop?: PreviewCuratorDrop; previewPaintings?: Painting[]; filters: GalleryFilters;
}) {
  const published = previewDrop ?? drop;
  const preview = !published && Boolean(previewPaintings?.length);
  const latest = published?.paintings ?? previewPaintings?.slice(0, 5) ?? [];
  return (
    <section className="curator-shelf" id="curator" aria-labelledby="curator-title">
      <div>
        <h2 id="curator-title">Curated this week</h2>
        {published ? <p className="curator-shelf-date"><time dateTime={published.day}>{isoWeekLabel(published.day)}</time></p> : <p>{preview ? "Sample paintings for this preview." : "New museum finds join the collection every week."}</p>}
      </div>
      {latest.length > 0 && <CuratorRail label={preview ? "Preview sample paintings" : "From the latest drop"}>
        {latest.map((painting) => {
          const matching = "href" in painting ? matchingPublishedPainting(painting, previewPaintings ?? []) : undefined;
          return <li key={painting.id}>
          {"href" in painting
            ? <a href={painting.href} aria-label={painting.title} className="painting">
                <PaintingCard painting={matching ?? painting} publishedImage={matching ? undefined : {
                  src: previewRailImage(painting, 512),
                  srcSet: ([384, 512, 768, 1024] as const).map((width) => `${previewRailImage(painting, width)} ${width}w`).join(", "),
                }} />
              </a>
            : <Link href={paintingHref(painting.id, filters)} scroll={false} aria-label={painting.title} className="painting">
                <PaintingCard painting={painting} />
              </Link>}

        </li>;
        })}
      </CuratorRail>}
    </section>
  );
}
