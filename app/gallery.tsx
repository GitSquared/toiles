"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { filterHref, galleryParams, paintingHref } from "../lib/gallery-filter";
import { GALLERY_PAGE_SIZE, type GalleryPage } from "../lib/gallery-page";
import { blurPlaceholder } from "../lib/painting-blurhash";
import type { Painting } from "../lib/paintings";
import { GallerySkeleton } from "./gallery-skeleton";
import { SourceFilterBar } from "./source-filter";

// Keep one in-tab snapshot for the grid entry immediately behind a painting.
// Don't persist it across reloads or reuse it for a changed catalog.
type GridReturn = {
  identity: string;
  paintingId: string;
  items: Painting[];
  next: string | null;
  scrollY: number;
};
let previousGrid: GridReturn | null = null;

function sourceLink(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {
    // Older entries may have no usable link.
  }
  return undefined;
}

function ArtworkImage({ src, priority = false, painting }: { src: string; priority?: boolean; painting: Painting }) {
  const [unavailable, setUnavailable] = useState(false);
  const placeholder = blurPlaceholder(painting.blurHash);
  return unavailable ? (
    <span className="missing-image">Image unavailable</span>
  ) : placeholder && painting.width && painting.height ? (
    <Image unoptimized src={src} width={painting.width} height={painting.height} alt=""
      loading={priority ? "eager" : "lazy"} placeholder="blur" blurDataURL={placeholder}
      onError={() => setUnavailable(true)} />
  ) : (
    // Saved catalog URLs may be private app routes or approved museum URLs.
    // Avoid having the Next.js optimizer fetch arbitrary catalog hosts.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" decoding="async" loading={priority ? "eager" : "lazy"} onError={() => setUnavailable(true)} />
  );
}

// Match the gallery frame widths: one column on phones, two up to 55rem,
// then three inside the capped shell. The frame reserves 4:3 before loading.
const PREVIEW_SIZES = "(max-width: 34rem) calc(100vw - 2rem), (max-width: 55rem) calc((100vw - 4.52rem) / 2), (min-width: 91rem) 27.2rem, calc((100vw - 9.6rem) / 3)";

function PaintingPreview({ painting, position }: { painting: Painting; position: number }) {
  const [optimizedFailed, setOptimizedFailed] = useState(false);
  const localOriginal = `/api/art/${painting.id}`;
  if (optimizedFailed || painting.imageUrl !== localOriginal) {
    return <ArtworkImage src={painting.thumbnailUrl || painting.imageUrl} painting={painting} priority={position < 3} />;
  }
  const placeholder = blurPlaceholder(painting.blurHash);
  return (
    <Image
      src={localOriginal}
      placeholder={placeholder ? "blur" : "empty"}
      blurDataURL={placeholder}
      alt=""
      fill
      sizes={PREVIEW_SIZES}
      quality={75}
      loading={position < 3 ? "eager" : "lazy"}
      fetchPriority={position === 0 ? "high" : undefined}
      onError={() => setOptimizedFailed(true)}
    />
  );
}

export function Gallery({
  page, identity, selectedPainting,
}: { page: GalleryPage<Painting>; identity: string; selectedPainting?: Painting }) {
  const router = useRouter();
  const pathname = usePathname();
  const filters = page.filters;
  const [visible, setVisible] = useState(page.items);
  const [next, setNext] = useState(page.next);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"reload" | "retry" | null>(null);
  const [added, setAdded] = useState("");
  const request = useRef<AbortController | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const manualFocus = useRef<string | null>(null);
  const returnScroll = useRef<number | null>(null);
  const openedFromGrid = useRef(previousGrid?.paintingId === selectedPainting?.id && previousGrid?.identity === identity);
  const [selected, setSelected] = useState<Painting | null>(selectedPainting ?? null);
  const loadMore = useCallback(async (manual: boolean) => {
    if (!next || request.current || selected) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    const query = galleryParams(filters);
    query.set("after", next);
    try {
      const response = await fetch(`/api/gallery?${query}`, { signal: controller.signal, cache: "no-store" });
      if (response.status === 409) {
        if (!controller.signal.aborted) setError("reload");
        return;
      }
      if (!response.ok) throw new Error("Could not load gallery");
      const data: Pick<GalleryPage<Painting>, "items" | "next"> = await response.json();
      if (controller.signal.aborted) return;
      const seen = new Set(visible.map(({ id }) => id));
      const items = data.items.filter(({ id }) => !seen.has(id));
      if (manual) manualFocus.current = items[0]?.id ?? null;
      setVisible([...visible, ...items]);
      setNext(data.next);
      setAdded(items.length ? `${items.length} more ${items.length === 1 ? "painting" : "paintings"} loaded.` : "");
    } catch {
      if (!controller.signal.aborted) setError("retry");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [filters, next, selected, visible]);

  useEffect(() => {
    if (selectedPainting || !previousGrid) return;
    const saved = previousGrid;
    previousGrid = null;
    if (saved.identity !== identity) return;
    manualFocus.current = saved.paintingId;
    returnScroll.current = saved.scrollY;
    setVisible([...saved.items]);
    setNext(saved.next);
  }, [identity, selectedPainting]);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  useEffect(() => {
    if (!next || error || selected || !sentinel.current || typeof window.IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void loadMore(false);
    }, { rootMargin: "280px 0px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [error, loadMore, next, selected]);

  useEffect(() => {
    if (!manualFocus.current) return;
    const link = document.getElementById(`painting-link-${manualFocus.current}`);
    if (link) {
      link.focus({ preventScroll: returnScroll.current !== null });
      if (returnScroll.current !== null) {
        window.scrollTo({ top: returnScroll.current, behavior: "instant" });
        returnScroll.current = null;
      }
      manualFocus.current = null;
    }
  }, [visible]);

  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const viewer = dialog.current;
    if (!selected || !viewer) return;
    if (!viewer.open) viewer.showModal();
    closeButton.current?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [selected]);

  function handleClose() {
    setSelected(null);
    if (openedFromGrid.current) {
      openedFromGrid.current = false;
      router.back();
      return;
    }
    if (pathname.startsWith("/paintings/")) router.replace(filterHref(filters));
  }

  const source = selected ? sourceLink(selected.sourceUrl) : undefined;

  return (
    <>
      <SourceFilterBar facets={page.facets} filters={filters} allCounts={page.allCounts} />

      {visible.length > 0 ? (
        <ul className="grid" aria-busy={loading}>
          {visible.map((painting, index) => (
            <li key={painting.id}>
              <Link
                className="painting"
                href={paintingHref(painting.id, filters)}
                id={`painting-link-${painting.id}`}
                aria-haspopup="dialog"
                prefetch={false}
                onNavigate={() => {
                  previousGrid = { identity, paintingId: painting.id, items: visible, next, scrollY: window.scrollY };
                }}
              >
                <span className="painting-frame">
                  <PaintingPreview key={painting.imageUrl} painting={painting} position={index} />
                  <span className="zoom-indicator" aria-hidden="true">↗</span>
                </span>
                <span className="painting-info">
                  <span className="painting-title">{painting.title}</span>
                  <span className="painting-meta">
                    {[painting.artist, painting.date].filter(Boolean).join(" · ") || painting.sourceName}
                  </span>
                </span>
              </Link>
            </li>
          ))}
          {loading && <GallerySkeleton count={Math.max(1, Math.min(6, GALLERY_PAGE_SIZE, page.total - visible.length))} />}
        </ul>
      ) : (
        <div className="empty">
          <p className="empty-title">No paintings match these filters.</p>
          <p><Link href="/">Show all paintings</Link></p>
        </div>
      )}

      <p className="screen-reader-only" role="status">{added}</p>
      {next && (
        <div className="gallery-more" ref={sentinel}>
          {error && <p role="status">{error === "reload" ? "The collection changed." : "Could not load more paintings."}</p>}
          {error === "reload" ? (
            <a href={filterHref(filters)}>Reload collection</a>
          ) : (
            <button type="button" aria-disabled={loading} onClick={() => void loadMore(true)}>
              {loading ? "Loading paintings…" : error ? "Try again" : "Load more paintings"}
            </button>
          )}
        </div>
      )}

      <dialog ref={dialog} className="viewer" onClose={handleClose} aria-labelledby="painting-title">
        {selected && (
          <div
            className="viewer-stage"
            onClick={(event) => {
              if (event.target === event.currentTarget) dialog.current?.close();
            }}
          >
            <button
              ref={closeButton}
              className="close"
              type="button"
              aria-label="Close painting"
              onClick={() => dialog.current?.close()}
            >
              <span aria-hidden="true">×</span>
            </button>

            <figure className="viewer-figure">
              <div className="viewer-image">
                <ArtworkImage key={selected.imageUrl} src={selected.imageUrl} painting={selected} priority />
              </div>
              <figcaption className="viewer-caption">
                <div>
                  <h2 id="painting-title">{selected.title}</h2>
                  <p>{[selected.artist, selected.date].filter(Boolean).join(" · ") || "Artist and date not listed"}</p>
                </div>
                <div className="attribution">
                  {source ? (
                    <a href={source} target="_blank" rel="noopener noreferrer">
                      {selected.sourceName} <span aria-hidden="true">↗</span>
                    </a>
                  ) : <p>{selected.sourceName}</p>}
                  {selected.creditLine && <p>{selected.creditLine}</p>}
                  <p>{selected.license}</p>
                </div>
              </figcaption>
            </figure>
          </div>
        )}
      </dialog>
    </>
  );
}
