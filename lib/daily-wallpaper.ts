import { dailyPainting, parisDay } from "./home-editorial";
import { visiblePaintings } from "./editorial";
import { artworkUrl, type Painting } from "./paintings";
import { TOILES_ORIGIN } from "./share-metadata";

// Select first, then require an original: never quietly show a different work
// from the homepage, nor advertise a sample museum thumbnail as an original.
export function dailyWallpaper(paintings: readonly Painting[], now = new Date()) {
  const painting = dailyPainting(visiblePaintings([...paintings]), now);
  if (!painting?.imageRevision || !painting.imageBytes || !painting.width || !painting.height) return null;
  return {
    version: 1, date: parisDay(now), id: painting.id, revision: painting.imageRevision,
    imageUrl: new URL(artworkUrl(painting.id, painting.imageRevision), TOILES_ORIGIN).href,
    imageBytes: painting.imageBytes, width: painting.width, height: painting.height,
    title: painting.title,
    attribution: [painting.artist, painting.date, painting.sourceName, painting.creditLine, painting.license].filter(Boolean).join(" · "),
    detailUrl: new URL(`/paintings/${painting.id}`, TOILES_ORIGIN).href,
  };
}
