import { activeSource, filterPaintings, sourceFacets, type FilterablePainting } from "./gallery-filter";

export const GALLERY_PAGE_SIZE = 12;

export interface GalleryPage<T> {
  items: T[];
  source: string;
  facets: ReturnType<typeof sourceFacets>;
  total: number;
  allTotal: number;
  next: string | null;
}

export function galleryPage<T extends FilterablePainting>(
  paintings: readonly T[], queried: string | null | undefined,
): GalleryPage<T>;
export function galleryPage<T extends FilterablePainting>(
  paintings: readonly T[], queried: string | null | undefined, after: string,
): GalleryPage<T> | null;

/** A stable artwork id keeps the next page anchored if new works are prepended. */
export function galleryPage<T extends FilterablePainting>(
  paintings: readonly T[], queried: string | null | undefined, after?: string,
) {
  const facets = sourceFacets(paintings);
  const source = activeSource(queried, facets);
  const matching = filterPaintings(paintings, source);
  const offset = after !== undefined ? matching.findIndex((painting) => painting.id === after) + 1 : 0;
  if (after !== undefined && offset === 0) return null;
  const items = matching.slice(offset, offset + GALLERY_PAGE_SIZE);
  return {
    items, source, facets, total: matching.length, allTotal: paintings.length,
    next: offset + items.length < matching.length ? items.at(-1)?.id ?? null : null,
  };
}
