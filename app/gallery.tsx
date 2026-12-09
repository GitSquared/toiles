"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ALL_SOURCES,
  activeSource,
  filterHref,
  filterPaintings,
  paintingHref,
  sourceFacets,
} from "../lib/gallery-filter";
import type { Painting } from "../lib/paintings";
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

export function Gallery({ paintings, selectedId }: { paintings: Painting[]; selectedId?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  // The museum filter lives in the query string, so a filtered gallery is a
  // link that can be shared, reloaded and reached with the back button.
  const queried = useSearchParams().get("source");
  const current = activeSource(queried, sourceFacets(paintings));
  const visible = filterPaintings(paintings, current);
  const [selected, setSelected] = useState<Painting | null>(
    () => paintings.find((painting) => painting.id === selectedId) ?? null,
  );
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
      <SourceFilterBar paintings={paintings} />

      {visible.length > 0 ? (
        <ul className="grid">
          {visible.map((painting, index) => (
            <li key={painting.id}>
              <Link
                className="painting"
                href={paintingHref(painting.id, current)}
                aria-haspopup="dialog"
                onClick={() => { openedFromGrid = true; }}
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
        </ul>
      ) : (
        <div className="empty">
          <p className="empty-title">No paintings from this source yet.</p>
          <p><Link href={filterHref(ALL_SOURCES)}>Show all sources</Link></p>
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
