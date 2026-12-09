// The gallery filter is UI state, not catalog data: it groups an already-read
// catalog by where each work comes from and reads that choice from the URL.
// A painting's source-qualified id (`<source>-<remoteId>`) carries a stable
// source id, so the filter keeps working when the catalog or its order changes.
// Keeping this pure makes it testable and keeps the client component thin.

/** The query value that means "no source filter". */
export const ALL_SOURCES = "all";

/** The smallest shape the filter needs; a full Painting satisfies it. */
export interface FilterablePainting {
  id: string;
  sourceName: string;
}

export interface SourceFacet {
  /** Stable source id: the prefix of a source-qualified painting id. */
  id: string;
  name: string;
  count: number;
}

/** The stable source id of a painting, taken from its source-qualified id. */
export function sourceIdOf(painting: FilterablePainting): string {
  const separator = painting.id.indexOf("-");
  return separator > 0 ? painting.id.slice(0, separator) : painting.id;
}

/** One facet per source in the catalog, with a count, ordered by name. */
export function sourceFacets(paintings: readonly FilterablePainting[]): SourceFacet[] {
  const facets = new Map<string, SourceFacet>();
  for (const painting of paintings) {
    const id = sourceIdOf(painting);
    const facet = facets.get(id);
    if (facet) facet.count += 1;
    else facets.set(id, { id, name: painting.sourceName, count: 1 });
  }
  return [...facets.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Resolve a query value to the source actually shown. Absent, `all`, or a value
 * that no longer names a source all fall back to the unfiltered gallery, so a
 * stale or hand-edited link never strands the visitor on an empty grid.
 */
export function activeSource(
  queried: string | null | undefined,
  facets: readonly SourceFacet[],
): string {
  if (!queried || queried === ALL_SOURCES) return ALL_SOURCES;
  return facets.some((facet) => facet.id === queried) ? queried : ALL_SOURCES;
}

export function filterPaintings<T extends FilterablePainting>(
  paintings: readonly T[],
  source: string,
): T[] {
  if (source === ALL_SOURCES) return [...paintings];
  return paintings.filter((painting) => sourceIdOf(painting) === source);
}

/** The gallery URL for a source, kept clean when nothing is filtered. */
export function filterHref(source: string): string {
  return source === ALL_SOURCES ? "/" : `/?source=${encodeURIComponent(source)}`;
}

/** The shareable URL for one painting, carrying the active filter with it. */
export function paintingHref(id: string, source: string): string {
  const base = `/paintings/${encodeURIComponent(id)}`;
  return source === ALL_SOURCES ? base : `${base}?source=${encodeURIComponent(source)}`;
}
