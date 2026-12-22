"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { Painting } from "../lib/paintings";
import { ArtworkImage } from "./painting-card";

function sourceLink(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {
    // Older entries may have no usable link.
  }
  return undefined;
}

export function PaintingViewer({ selected, morphId = null, handleClose }: { selected: Painting | null; morphId?: string | null; handleClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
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
  const source = selected ? sourceLink(selected.sourceUrl) : undefined;
  return (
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
  );
}
