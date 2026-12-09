"use client";

import { useEffect, useRef, useState } from "react";
import type { readCatalog } from "../lib/catalog";

type Painting = Awaited<ReturnType<typeof readCatalog>>[number];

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

export function Gallery({ paintings }: { paintings: Painting[] }) {
  const [selected, setSelected] = useState<Painting | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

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
    const previousOpener = opener.current;
    opener.current = null;
    previousOpener?.focus();
  }

  const source = selected ? sourceLink(selected.sourceUrl) : undefined;

  return (
    <>
      <ul className="grid">
        {paintings.map((painting, index) => (
          <li key={painting.id}>
            <button
              className="painting"
              type="button"
              aria-haspopup="dialog"
              onClick={(event) => {
                opener.current = event.currentTarget;
                setSelected(painting);
              }}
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
            </button>
          </li>
        ))}
      </ul>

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
