"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ALL_SOURCES, filterHref, paintingHref } from "../lib/gallery-filter";
import { GALLERY_PAGE_SIZE, type GalleryPage } from "../lib/gallery-page";
import type { Painting } from "../lib/paintings";
import { GallerySkeleton } from "./gallery-skeleton";
import { SourceFilterBar } from "./source-filter";

// A painting opened from the grid is a pushed history entry, so closing the
// viewer can step back to the gallery. A painting opened from a pasted URL has
// no gallery entry behind it, so closing replaces the current entry instead of
// leaving the site. The module holds the flag across the route remount.
let openedFromGrid = false;

function sourceLink(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {
    // Older entries may have no usable link.
  }
  return undefined;
}

function ArtworkImage({ src, priority = false }: { src: string; priority?: boolean }) {
  const [unavailable, setUnavailable] = useState(false);
  return unavailable ? (
    <span className="missing-image">Image unavailable</span>
  ) : (
    // Saved catalog URLs may be private app routes or approved museum URLs.
    // Avoid having the Next.js optimizer fetch arbitrary catalog hosts.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" decoding="async" loading={priority ? "eager" : "lazy"} onError={() => setUnavailable(true)} />
  );
}

export function Gallery({ page, selectedPainting }: { page: GalleryPage<Painting>; selectedPainting?: Painting }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = page.source;
  const [visible, setVisible] = useState(page.items);
  const [next, setNext] = useState(page.next);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"reload" | "retry" | null>(null);
  const [added, setAdded] = useState("");
  const request = useRef<AbortController | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const manualFocus = useRef<string | null>(null);
  const newLink = useRef<HTMLAnchorElement | null>(null);
  const [selected, setSelected] = useState<Painting | null>(selectedPainting ?? null);
  const loadMore = useCallback(async (manual: boolean) => {
    if (!next || request.current || selected) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    const query = new URLSearchParams({ after: next, source: current });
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
  }, [current, next, selected, visible]);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  useEffect(() => {
    if (!next || error || selected || !sentinel.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void loadMore(false);
    }, { rootMargin: "280px 0px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [error, loadMore, next, selected]);

  useEffect(() => {
    if (manualFocus.current && newLink.current) {
      newLink.current.focus();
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
    if (openedFromGrid) {
      openedFromGrid = false;
      router.back();
      return;
    }
    if (pathname.startsWith("/paintings/")) router.replace(filterHref(current));
  }

  const source = selected ? sourceLink(selected.sourceUrl) : undefined;

  return (
    <>
      <SourceFilterBar facets={page.facets} current={current} total={page.allTotal} />

      {visible.length > 0 ? (
        <ul className="grid" aria-busy={loading}>
          {visible.map((painting, index) => (
            <li key={painting.id}>
              <Link
                className="painting"
                href={paintingHref(painting.id, current)}
                ref={painting.id === manualFocus.current ? newLink : undefined}
                aria-haspopup="dialog"
                prefetch={false}
                onNavigate={() => { openedFromGrid = true; }}
              >
                <span className="painting-frame">
                  <ArtworkImage src={painting.thumbnailUrl || painting.imageUrl} priority={index < 3} />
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
          <p className="empty-title">No paintings from this source yet.</p>
          <p><Link href={filterHref(ALL_SOURCES)}>Show all sources</Link></p>
        </div>
      )}

      <p className="screen-reader-only" role="status">{added}</p>
      {next && (
        <div className="gallery-more" ref={sentinel}>
          {error && <p role="status">{error === "reload" ? "The collection changed." : "Could not load more paintings."}</p>}
          {error === "reload" ? (
            <a href={filterHref(current)}>Reload collection</a>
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
                <ArtworkImage key={selected.imageUrl} src={selected.imageUrl} priority />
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
