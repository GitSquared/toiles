"use client";

import Image from "next/image";
import { useState } from "react";
import { blurPlaceholder } from "../lib/painting-blurhash";
import { artworkUrl, type Painting } from "../lib/paintings";

export function ArtworkImage({ src, priority = false, painting }: { src: string; priority?: boolean; painting: Painting }) {
  const [unavailable, setUnavailable] = useState(false);
  const placeholder = blurPlaceholder(painting.blurHash);
  return unavailable ? (
    <span className="missing-image">Image unavailable</span>
  ) : placeholder && painting.width && painting.height ? (
    <Image unoptimized src={src} width={painting.width} height={painting.height} alt=""
      loading={priority ? "eager" : "lazy"} placeholder="blur" blurDataURL={placeholder}
      onError={() => setUnavailable(true)} />
  ) : (
    // Saved catalog URLs may be private app routes or approved museum URLs.
    // Avoid having the Next.js optimizer fetch arbitrary catalog hosts.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" decoding="async" loading={priority ? "eager" : "lazy"} onError={() => setUnavailable(true)} />
  );
}

// Match the gallery frame widths: one column on phones, two up to 55rem,
// then three inside the capped shell. The frame reserves 4:3 before loading.
const PREVIEW_SIZES = "(max-width: 34rem) calc(100vw - 2rem), (max-width: 55rem) calc((100vw - 4.52rem) / 2), (min-width: 91rem) 27.2rem, calc((100vw - 9.6rem) / 3)";

function PaintingPreview({ painting, sizes }: { painting: Painting; sizes: string }) {
  const [optimizedFailed, setOptimizedFailed] = useState(false);
  const [optimizedLoaded, setOptimizedLoaded] = useState(false);
  const placeholder = blurPlaceholder(painting.blurHash);
  const localOriginal = artworkUrl(painting.id, painting.imageRevision);
  if (!optimizedFailed && painting.imageUrl === `https://toiles.gaby.dev${localOriginal}`) {
    const derivative = (width: number) => `https://toiles.gaby.dev/_next/image?url=${encodeURIComponent(localOriginal)}&w=${width}&q=75`;
    return <img src={derivative(512)}
      style={!optimizedLoaded && placeholder ? { backgroundImage: `url("${placeholder}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
      onLoad={() => setOptimizedLoaded(true)} srcSet={[384, 512, 768, 1024].map(width => `${derivative(width)} ${width}w`).join(", ")}
      sizes={sizes} loading="lazy" decoding="async" alt="" onError={() => setOptimizedFailed(true)} />;
  }
  if (optimizedFailed || painting.imageUrl !== localOriginal) {
    return <ArtworkImage src={painting.thumbnailUrl || painting.imageUrl} painting={painting} />;
  }
  return (
    <Image
      src={localOriginal}
      placeholder={placeholder ? "blur" : "empty"}
      blurDataURL={placeholder}
      alt=""
      fill
      sizes={sizes}
      quality={75}
      loading="lazy"
      onError={() => setOptimizedFailed(true)}
    />
  );
}


export function PaintingCard({ painting, publishedImage, sizes = PREVIEW_SIZES, frameId, morph }: {
  painting: Painting | Pick<Painting, "title">;
  publishedImage?: { src: string; srcSet?: string };
  sizes?: string; frameId?: string; morph?: boolean;
}) {
  const local = "imageUrl" in painting ? painting : undefined;
  return <>
    <span className="painting-frame" id={frameId} data-morph={morph || undefined}>
      {publishedImage
        ? <img src={publishedImage.src} srcSet={publishedImage.srcSet} sizes={sizes} alt="" decoding="async" loading="lazy" />
        : local && <PaintingPreview key={local.imageUrl} painting={local} sizes={sizes} />}
    </span>
    <span className="painting-info">
      <span className="painting-title">{painting.title}</span>
      {local && <span className="painting-meta">{[local.artist, local.date].filter(Boolean).join(" · ") || local.sourceName}</span>}
    </span>
  </>;
}
