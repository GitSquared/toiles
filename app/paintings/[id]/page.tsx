import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { readCatalogState } from "../../../lib/catalog";
import { isEditoriallyExcluded } from "../../../lib/editorial";
import type { GalleryQuery } from "../../../lib/gallery-filter";
import { PAINTING_ID } from "../../../lib/paintings";
import { paintingShareMetadata } from "../../../lib/share-metadata";
import { Collection } from "../../collection";

export const dynamic = "force-dynamic";

// Metadata and the page body read the catalog once per request.
const loadCatalog = cache(readCatalogState);

async function loadPainting(id: string) {
  if (!PAINTING_ID.test(id) || isEditoriallyExcluded(id)) return null;
  const { paintings } = await loadCatalog();
  return paintings.find((painting) => painting.id === id) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const painting = await loadPainting(id);
  if (!painting) return { title: "Painting not on view — Toiles" };
  return paintingShareMetadata(painting);
}

export default async function PaintingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<GalleryQuery> }) {
  const { id } = await params;
  const painting = await loadPainting(id);
  if (!painting) notFound();
  const [{ paintings, unavailable, drop }, queried] = await Promise.all([loadCatalog(), searchParams]);
  return <Collection paintings={paintings} queried={queried} unavailable={unavailable} drop={drop} selected={painting} />;
}
