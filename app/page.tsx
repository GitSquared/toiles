import { Suspense } from "react";
import { readCatalogState } from "../lib/catalog";
import { Collection } from "./collection";
import { LoadingGallery } from "./gallery-loading";

export const dynamic = "force-dynamic";

type HomeProps = { searchParams: Promise<{ source?: string | string[] }> };

async function GalleryContent({ searchParams }: HomeProps) {
  const [{ paintings, unavailable }, { source }] = await Promise.all([readCatalogState(), searchParams]);
  return <Collection paintings={paintings} queried={typeof source === "string" ? source : undefined} unavailable={unavailable} />;
}

export default function HomePage(props: HomeProps) {
  return (
    <Suspense fallback={<LoadingGallery />}>
      <GalleryContent {...props} />
    </Suspense>
  );
}
