import { Suspense } from "react";
import type { GalleryQuery } from "../lib/gallery-filter";
import { readCatalogState } from "../lib/catalog";
import { Collection } from "./collection";
import { LoadingGallery } from "./gallery-loading";

export const dynamic = "force-dynamic";

type HomeProps = { searchParams: Promise<GalleryQuery> };

async function GalleryContent({ searchParams }: HomeProps) {
  const [{ paintings, unavailable }, queried] = await Promise.all([readCatalogState(), searchParams]);
  return <Collection paintings={paintings} queried={queried} unavailable={unavailable} />;
}

export default function HomePage(props: HomeProps) {
  return (
    <Suspense fallback={<LoadingGallery />}>
      <GalleryContent {...props} />
    </Suspense>
  );
}
