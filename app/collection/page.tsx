import { readCatalogState } from "../../lib/catalog";
import type { GalleryQuery } from "../../lib/gallery-filter";
import { Collection } from "../collection";

export const dynamic = "force-dynamic";
export const metadata = { title: "Toiles Collection — Toiles" };

export default async function CollectionPage({ searchParams }: { searchParams: Promise<GalleryQuery> }) {
  const [{ paintings, unavailable }, queried] = await Promise.all([readCatalogState(), searchParams]);
  return <Collection paintings={paintings} queried={queried} unavailable={unavailable} />;
}
