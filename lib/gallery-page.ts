import { filterGallery, type GalleryFacets, type GalleryFilters, type GalleryQuery, type FilterablePainting } from "./gallery-filter";

export const GALLERY_PAGE_SIZE = 12;

export interface GalleryPage<T> {
  items: T[];
  filters: GalleryFilters;
  facets: GalleryFacets;
  allCounts: Record<keyof GalleryFilters, number>;
  total: number;
  next: string | null;
}

export function galleryPage<T extends FilterablePainting>(
  paintings: readonly T[], queried?: GalleryQuery,
): GalleryPage<T>;
export function galleryPage<T extends FilterablePainting>(
  paintings: readonly T[], queried: GalleryQuery, after: string,
): GalleryPage<T> | null;

/** A stable artwork id keeps the next page anchored if new works are prepended. */
export function galleryPage<T extends FilterablePainting>(
  paintings: readonly T[], queried: GalleryQuery = {}, after?: string,
) {
  const { matching, facets, filters, allCounts } = filterGallery(paintings, queried);
  const offset = after !== undefined ? matching.findIndex((painting) => painting.id === after) + 1 : 0;
  if (after !== undefined && offset === 0) return null;
  const items = matching.slice(offset, offset + GALLERY_PAGE_SIZE);
  return {
    items, filters, facets, allCounts, total: matching.length,
    next: offset + items.length < matching.length ? items.at(-1)?.id ?? null : null,
  };
}
