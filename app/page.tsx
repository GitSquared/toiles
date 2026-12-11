import { cache, Suspense } from "react";
import type { GalleryQuery } from "../lib/gallery-filter";
import { readCatalogState } from "../lib/catalog";
import { galleryShareMetadata } from "../lib/share-metadata";
import { Collection } from "./collection";
import { LoadingGallery } from "./gallery-loading";

export const dynamic = "force-dynamic";

type HomeProps = { searchParams: Promise<GalleryQuery> };

const loadCatalog = cache(readCatalogState);

export async function generateMetadata() {
  const { paintings } = await loadCatalog();
  return galleryShareMetadata(paintings);
}

async function GalleryContent({ searchParams }: HomeProps) {
  const [{ paintings, unavailable, drop }, queried] = await Promise.all([loadCatalog(), searchParams]);
  return <Collection paintings={paintings} queried={queried} unavailable={unavailable} drop={drop} />;
}

export default function HomePage(props: HomeProps) {
  return (
    <Suspense fallback={<LoadingGallery />}>
      <GalleryContent {...props} />
    </Suspense>
  );
}
