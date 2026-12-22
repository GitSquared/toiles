import Image from "next/image";
import { artworkUrl, type Painting } from "../lib/paintings";
import { blurPlaceholder } from "../lib/painting-blurhash";
import { isoWeekLabel, type CuratorDrop } from "../lib/home-editorial";
import { previewRailImage, matchingPublishedPainting, type PreviewCuratorDrop } from "../lib/preview-curator-drop";

import { PaintingCard } from "./painting-card";
import { CuratorRail } from "./curator-rail";
import { SiteNav } from "./site-nav";
import { HomePaintingLink } from "./home-viewer";

export function DailyHero({ painting, selected = false }: { painting?: Painting; selected?: boolean }) {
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
        sizes={painting.width && painting.height ? `(max-aspect-ratio: ${painting.width}/${painting.height}) ${Math.ceil(100 * painting.width / painting.height)}vh, 100vw` : "100vw"}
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
          <a className="today-view" href="https://github.com/GitSquared/toiles/releases/latest">
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />
            </svg>
            Download menu bar app
          </a>
        </div>
        {painting && <HomePaintingLink className="daily-hero-credit" painting={painting}>
          <div className="daily-hero-credit-title"><span>Toile of the day:</span> <cite>{painting.title}</cite></div>
          <p>{[painting.artist, painting.date, painting.sourceName].filter(Boolean).join(" · ")}</p>
        </HomePaintingLink>}
      </div>
    </header>
  );
}

export function CuratorShelf({ drop, previewDrop, previewPaintings }: {
  drop?: CuratorDrop; previewDrop?: PreviewCuratorDrop; previewPaintings?: Painting[];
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
            : <HomePaintingLink painting={painting} label={painting.title} className="painting">
                <PaintingCard painting={painting} />
              </HomePaintingLink>}

        </li>;
        })}
      </CuratorRail>}
    </section>
  );
}
