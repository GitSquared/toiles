import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { readCatalogState } from "../../../lib/catalog";
import { PAINTING_ID } from "../../../lib/paintings";
import { Collection } from "../../collection";

export const dynamic = "force-dynamic";

// Metadata and the page body read the catalog once per request.
const loadCatalog = cache(readCatalogState);

async function loadPainting(id: string) {
  if (!PAINTING_ID.test(id)) return null;
  const { paintings } = await loadCatalog();
  return paintings.find((painting) => painting.id === id) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const painting = await loadPainting(id);
  if (!painting) return {};
  const credit = [painting.artist, painting.date, painting.sourceName].filter(Boolean).join(" · ");
  return {
    title: `${painting.title} — Toiles`,
    description: credit ? `${credit}. ${painting.license}.` : `${painting.license}.`,
  };
}

export default async function PaintingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ source?: string | string[] }> }) {
  const { id } = await params;
  const painting = await loadPainting(id);
  if (!painting) notFound();
  const [{ paintings, unavailable }, { source }] = await Promise.all([loadCatalog(), searchParams]);
  return <Collection paintings={paintings} queried={typeof source === "string" ? source : undefined} unavailable={unavailable} selected={painting} />;
}
