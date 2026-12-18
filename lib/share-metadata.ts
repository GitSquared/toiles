import type { Metadata } from "next";
import { isEditoriallyExcluded } from "./editorial";
import { artworkUrl, IMAGE_REVISION, PAINTING_ID, type Painting } from "./paintings";
import { dailyPainting } from "./home-editorial";
import { sourceForId } from "./sources/source";

export const TOILES_ORIGIN = "https://toiles.gaby.dev";
export const GALLERY_TITLE = "Toiles";
export const GALLERY_DESCRIPTION = "An ever-growing gallery of paintings from open museum collections.";

type ShareImage = { url: string; alt: string };

function renderOrigin(): string {
  const host = process.env.VERCEL_URL;
  return process.env.VERCEL_ENV === "preview" && host && /^[a-z0-9-]+[.]vercel[.]app$/i.test(host)
    ? `https://${host}`
    : TOILES_ORIGIN;
}

export function artworkShareImage(painting: Painting, variant: "daily-v2" | "work-v2" = "work-v2"): ShareImage | undefined {
  if (!PAINTING_ID.test(painting.id) || isEditoriallyExcluded(painting.id)) return;
  const artwork = artworkUrl(painting.id, painting.imageRevision);
  let url: string | undefined;
  if (painting.imageUrl === artwork && painting.imageRevision && IMAGE_REVISION.test(painting.imageRevision)) {
    return { url: new URL(`/api/share/${variant}/${painting.id}/${painting.imageRevision}`, renderOrigin()).href, alt: painting.title };
  }
  if (painting.imageUrl === artwork) {
    // Reuse the same optimized CDN derivative as the gallery. The underlying
    // route still verifies that this artwork and revision are on view.
    const params = new URLSearchParams({ url: artwork, w: "1024", q: "75" });
    url = new URL(`/_next/image?${params}`, TOILES_ORIGIN).href;
  } else {
    // The local sample uses museum URLs, not stored /api/art assets. Do not
    // send an external URL through the application's image optimizer.
    const source = sourceForId(painting.id);
    url = [painting.thumbnailUrl, painting.imageUrl]
      .find((candidate): candidate is string => !!candidate && !!source?.imageUrl(candidate));
  }
  return url ? { url, alt: painting.title } : undefined;
}

function shareMetadata(path: string, title: string, description: string, image?: ShareImage) {
  const url = new URL(path, TOILES_ORIGIN).href;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: GALLERY_TITLE,
      url,
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  } satisfies Metadata;
}

export function paintingShareMetadata(painting: Painting) {
  const attribution = [painting.artist, painting.date, painting.sourceName]
    .map((part) => part?.trim()).filter(Boolean).join(" · ");
  const description = [attribution, painting.license].filter(Boolean).join(". ") + ".";
  return shareMetadata(
    `/paintings/${encodeURIComponent(painting.id)}`,
    `${painting.title} — ${GALLERY_TITLE}`,
    description,
    artworkShareImage(painting),
  );
}

export function galleryShareMetadata(paintings: readonly Painting[], now = new Date()) {
  const featured = dailyPainting(paintings.filter(({ id }) => !isEditoriallyExcluded(id)), now);
  const image = (featured && artworkShareImage(featured, "daily-v2")) ?? paintings.map((painting) => artworkShareImage(painting, "daily-v2")).find(Boolean);
  return shareMetadata("/", GALLERY_TITLE, GALLERY_DESCRIPTION, image);
}
