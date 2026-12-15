import type { Catalog } from "./catalog";
import { visiblePaintings } from "./editorial";
import { artworkUrl } from "./paintings";

const origin = "https://toiles.gaby.dev";

// Mirror the homepage's published collection semantics. The new batch is
// prepended atomically alongside lastRun. Never read or serialize pending.
export function publicCuratorDrop({ lastRun, paintings }: Pick<Catalog, "lastRun" | "paintings">) {
  if (!lastRun || lastRun.added === 0) return null;
  const items = visiblePaintings(paintings.slice(0, lastRun.added)).map(({ id, title, imageRevision }) => ({
    id,
    title,
    imageUrl: origin + artworkUrl(id, imageRevision),
    href: `${origin}/paintings/${id}`,
  }));
  return items.length ? { day: lastRun.day, paintings: items } : null;
}
