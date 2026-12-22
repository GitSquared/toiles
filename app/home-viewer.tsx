"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { paintingHref, DEFAULT_FILTERS } from "../lib/gallery-filter";
import type { Painting } from "../lib/paintings";
import { PaintingViewer } from "./painting-viewer";

const OpenPainting = createContext<((painting: Painting, trigger: HTMLElement) => void) | null>(null);

// Like the collection's viewer, keep the page mounted during wall inspection.
// A direct/reloaded canonical artwork URL still renders the collection viewer.
export function HomeViewer({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<Painting | null>(null);
  const visited = useRef(new Map<string, { painting: Painting; trigger: HTMLElement }>());
  const current = useRef<string | null>(null);
  const initialTitle = useRef<string | null>(null);
  const display = useCallback((painting: Painting | null) => {
    const previous = current.current;
    current.current = painting?.id ?? null;
    setSelected(painting);
    document.title = painting ? `${painting.title} — Toiles` : initialTitle.current ?? "Toiles";
    if (!painting && previous) requestAnimationFrame(() => visited.current.get(previous)?.trigger.focus({ preventScroll: true }));
  }, []);
  const open = useCallback((painting: Painting, trigger: HTMLElement) => {
    if (current.current) return;
    initialTitle.current = document.title;
    visited.current.set(painting.id, { painting, trigger });
    window.history.pushState({ toilesHome: { paintingId: painting.id } }, "", paintingHref(painting.id, DEFAULT_FILTERS));
    display(painting);
  }, [display]);
  useEffect(() => {
    const restore = (event: PopStateEvent) => {
      const marker = event.state?.toilesHome;
      const entry = marker && visited.current.get(marker.paintingId);
      if (entry && window.location.pathname + window.location.search === paintingHref(entry.painting.id, DEFAULT_FILTERS)) display(entry.painting);
      else if (window.location.pathname === "/") display(null);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [display]);
  return <OpenPainting.Provider value={open}>
    {children}
    <PaintingViewer selected={selected} handleClose={() => {
      if (current.current) window.history.back();
    }} />
  </OpenPainting.Provider>;
}

export function HomePaintingLink({ painting, className, children, label }: { painting: Painting; className: string; children: ReactNode; label?: string }) {
  const open = useContext(OpenPainting);
  const link = useRef<HTMLAnchorElement>(null);
  return <Link ref={link} href={paintingHref(painting.id, DEFAULT_FILTERS)} className={className}
    aria-label={label} aria-haspopup={open ? "dialog" : undefined} prefetch={false} scroll={false}
    onNavigate={event => {
      if (!open || !link.current) return;
      event.preventDefault();
      open(painting, link.current);
    }}>{children}</Link>;
}
