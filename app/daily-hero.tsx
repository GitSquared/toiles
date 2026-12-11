import Image from "next/image";
import Link from "next/link";
import { artworkUrl, type Painting } from "../lib/paintings";
import { DEFAULT_FILTERS, paintingHref, type GalleryFilters } from "../lib/gallery-filter";
import { blurPlaceholder } from "../lib/painting-blurhash";
import { isNewThisWeek, type CuratorDrop } from "../lib/home-editorial";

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
        <nav className="today-nav" aria-label="Toiles">
          <Link href="/" className="today-brand"><span className="today-mark" aria-hidden="true" />Toiles</Link>
          <div className="today-links">
            <a href="#today" className="today-nav-current">Today</a>
            <a href="#curator">Curator</a>
            <a href="#collection">Collection</a>
          </div>
        </nav>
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

const dropDate = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", timeZone: "UTC" });
export function CuratorShelf({ drop, filters }: { drop?: CuratorDrop; filters: GalleryFilters }) {
  const latest = drop?.paintings ?? [];
  const newThisWeek = drop && isNewThisWeek(drop.day);
  return (
    <section className="curator-shelf" id="curator" aria-labelledby="curator-title">
      <div>
        <h2 id="curator-title">{newThisWeek ? "New this week" : "From the Curator"}</h2>
        {drop ? <p><time dateTime={drop.day}>{dropDate.format(new Date(drop.day))}</time> · {latest.length} {latest.length === 1 ? "painting" : "paintings"} in the latest drop</p> : <p>New museum finds join the collection every week.</p>}
      </div>
      {latest.length > 0 && <ul aria-label="From the latest drop" className="curator-shelf-paintings">
        {latest.slice(0, 3).map((painting) => <li key={painting.id}>
          <Link href={paintingHref(painting.id, filters)} scroll={false} aria-label={painting.title} className="curator-shelf-picture">
            <Image src={painting.imageUrl} unoptimized={painting.imageUrl !== artworkUrl(painting.id, painting.imageRevision)} fill sizes="112px" alt="" />
          </Link>
        </li>)}
      </ul>}
    </section>
  );
}
