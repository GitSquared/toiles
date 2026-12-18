import { parisDay } from "./home-editorial";
import { canServeDaily } from "./daily-selection";
import { artworkUrl, type Painting } from "./paintings";
import { TOILES_ORIGIN } from "./share-metadata";

export function dailyWallpaper(painting: Painting | undefined, now = new Date()) {
  if (!painting || !canServeDaily(painting)) return null;
  return {
    version: 1, date: parisDay(now), id: painting.id, revision: painting.imageRevision,
    imageUrl: new URL(artworkUrl(painting.id, painting.imageRevision), TOILES_ORIGIN).href,
    imageBytes: painting.imageBytes, width: painting.width, height: painting.height,
    title: painting.title,
    attribution: [painting.artist, painting.date, painting.sourceName, painting.creditLine, painting.license].filter(Boolean).join(" · "),
    detailUrl: new URL(`/paintings/${painting.id}`, TOILES_ORIGIN).href,
  };
}
