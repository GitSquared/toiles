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
          <p className="daily-hero-kicker">One painting, every day</p>
          <h1>A painting<br /><em>a day.</em></h1>
          <p className="daily-hero-lede">Museum paintings for your desktop. A new spotlight every day, fresh finds every week.</p>
          {painting && <Link className="today-view" href={paintingHref(painting.id, filters ?? DEFAULT_FILTERS)} scroll={false}>View today’s painting <span aria-hidden="true">↗</span></Link>}
        </div>
        {painting && <div className="daily-hero-credit">
          <cite>{painting.title}</cite>
          <p>{[painting.artist, painting.date, painting.sourceName].filter(Boolean).join(" · ")}</p>
        </div>}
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
        <p className="daily-hero-kicker">The Curator · Weekly dispatch</p>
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
