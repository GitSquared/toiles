"use client";

import Link from "next/link";
import { flushSync } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { filterHref, galleryParams, paintingHref } from "../lib/gallery-filter";
import { GALLERY_PAGE_SIZE, type GalleryPage } from "../lib/gallery-page";
import { type Painting } from "../lib/paintings";
import { ArtworkImage, PaintingCard } from "./painting-card";
import { GallerySkeleton } from "./gallery-skeleton";

function sourceLink(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {
    // Older entries may have no usable link.
  }
  return undefined;
}

export function Gallery({
  page, identity, selectedPainting, seed,
}: { page: GalleryPage<Painting>; identity: string; selectedPainting?: Painting; seed?: string }) {
  const filters = page.filters;
  const [visible, setVisible] = useState(page.items);
  const [next, setNext] = useState(page.next);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"reload" | "retry" | null>(null);
  const [added, setAdded] = useState("");
  const request = useRef<AbortController | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const manualFocus = useRef<string | null>(null);
  const [selected, setSelected] = useState<Painting | null>(selectedPainting ?? null);
  const selection = useRef(selected);
  const openedFromGrid = useRef(false);
  const gridHref = useRef(filterHref(filters));
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const activeMorph = useRef<ViewTransition | null>(null);
  const [morphId, setMorphId] = useState<string | null>(null);

  const showPainting = useCallback((painting: Painting | null, updateUrl?: () => void) => {
    const previous = selection.current;
    if (previous?.id === painting?.id) return;
    selection.current = painting;
    const id = painting?.id ?? previous?.id;
    const frame = id && document.getElementById(`painting-frame-${id}`);
    const bounds = frame ? frame.getBoundingClientRect() : null;
    const onScreen = bounds && bounds.bottom > 0 && bounds.top < window.innerHeight;
    const motion = onScreen && typeof document.startViewTransition === "function"
      && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    activeMorph.current?.skipTransition();
    activeMorph.current = null;
    function update() {
      // A newer history gesture can supersede an update before its capture.
      if (selection.current !== painting) return;
      updateUrl?.();
      document.title = painting ? `${painting.title} — Toiles` : "Toiles";
      flushSync(() => setSelected(painting));
      if (!painting && id) {
        document.getElementById(`painting-link-${id}`)?.focus({ preventScroll: true });
      }
    }
    if (!motion || !id) {
      flushSync(() => setMorphId(null));
      update();
      return;
    }

    // Only the visible endpoint gets the name. The grid remains mounted under
    // the dialog, so naming both would cause the browser to skip the animation.
    flushSync(() => setMorphId(id));
    const transition = document.startViewTransition(update);
    activeMorph.current = transition;
    // Interrupted transitions may reject ready; the underlying UI still updates.
    void transition.ready.catch(() => {});
    function finish() {
      if (activeMorph.current !== transition) return;
      activeMorph.current = null;
      setMorphId(null);
    }
    void transition.finished.then(finish, finish);
  }, []);

  useEffect(() => {
    function restore(event: PopStateEvent) {
      const current = window.location.pathname + window.location.search;
      const marker = event.state?.toilesGallery;
      if (marker?.identity === identity) {
        const painting = visible.find(({ id }) => id === marker.paintingId);
        if (!painting || current !== paintingHref(painting.id, filters)) return;
        openedFromGrid.current = true;
        showPainting(painting);
      } else if (current === gridHref.current) {
        openedFromGrid.current = false;
        showPainting(null);
      }
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [filters, identity, showPainting, visible]);

  const loadMore = useCallback(async (manual: boolean) => {
    if (!next || request.current || selected) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    const query = galleryParams(filters);
    query.set("after", next);
    if (seed) query.set("seed", seed);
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
  }, [filters, next, seed, selected, visible]);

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
      link.focus();
      manualFocus.current = null;
    }
  }, [visible]);

  useLayoutEffect(() => {
    const viewer = dialog.current;
    if (!viewer) return;
    if (!selected) {
      if (viewer.open) viewer.close();
      return;
    }
    if (!viewer.open) viewer.showModal();
    closeButton.current?.focus({ preventScroll: true });

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [selected]);

  // Keep the canonical href for reloads/new tabs, but keep this gallery
  // mounted on same-wall navigation so an open viewer never resets the wall.
  function handleClose() {
    if (!selection.current) return;
    if (openedFromGrid.current) window.history.back();
    else showPainting(null, () => window.history.replaceState(null, "", gridHref.current));
  }

  const source = selected ? sourceLink(selected.sourceUrl) : undefined;

  return (
    <>
      {visible.length > 0 ? (
        <ul className="grid" aria-busy={loading}>
          {visible.map((painting) => (
            <li key={painting.id}>
              <Link
                className="painting"
                href={paintingHref(painting.id, filters)}
                id={`painting-link-${painting.id}`}
                aria-haspopup="dialog"
                prefetch={false}
                onNavigate={(event) => {
                  event.preventDefault();
                  gridHref.current = window.location.pathname + window.location.search;
                  showPainting(painting, () => {
                    window.history.pushState(
                      { toilesGallery: { identity, paintingId: painting.id } },
                      "",
                      paintingHref(painting.id, filters),
                    );
                    openedFromGrid.current = true;
                  });
                }}
              >
                <PaintingCard painting={painting} frameId={`painting-frame-${painting.id}`} morph={!selected && morphId === painting.id} />
              </Link>
            </li>
          ))}
          {loading && <GallerySkeleton count={Math.max(1, Math.min(6, GALLERY_PAGE_SIZE, page.total - visible.length))} />}
        </ul>
      ) : (
        <div className="empty">
          <p className="empty-title">No paintings match these filters.</p>
          <p><Link href="/collection">Show all paintings</Link></p>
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

      <dialog ref={dialog} className="viewer" aria-labelledby="painting-title" onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}>
        {selected && (
          <div
            className="viewer-stage"
            onClick={(event) => {
              if (event.target === event.currentTarget) handleClose();
            }}
          >
            <button
              ref={closeButton}
              className="close"
              type="button"
              aria-label="Close painting"
              onClick={handleClose}
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>

            <figure className="viewer-figure">
              <div
                className="viewer-image"
                data-morph={morphId === selected.id || undefined}
                style={{ "--viewer-ratio": selected.width && selected.height
                  ? selected.width / selected.height : 4 / 3 } as CSSProperties}
              >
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
