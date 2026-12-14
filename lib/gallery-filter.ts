import { periodName, periodsOf } from "./gallery-period";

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
  artist?: string | null;
  date?: string | null;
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
export function filterHref(filters: GalleryFilters | string): string {
  return filteredPath("/collection", filters);
}

/** The shareable URL for one painting, carrying the active filter with it. */
export function paintingHref(id: string, filters: GalleryFilters | string): string {
  return filteredPath(`/paintings/${encodeURIComponent(id)}`, filters);
}

function filteredPath(path: string, filters: GalleryFilters | string) {
  const query = galleryParams(typeof filters === "string" ? { ...DEFAULT_FILTERS, source: filters } : filters).toString();
  return query ? `${path}?${query}` : path;
}

export type GalleryFilter = "source" | "painter" | "period";
export type GalleryFilters = Record<GalleryFilter, string>;
export type GalleryQuery = Partial<Record<GalleryFilter, string | string[] | null>>;
export type GalleryFacets = Record<GalleryFilter, SourceFacet[]>;
export const FILTER_KEYS: readonly GalleryFilter[] = ["source", "painter", "period"];
export const DEFAULT_FILTERS: GalleryFilters = { source: "all", painter: "all", period: "all" };
export const FILTER_LENGTH: Record<GalleryFilter, number> = { source: 32, painter: 500, period: 10 };
export const NO_ARTIST = "~unknown";

function painterName(artist: string | null | undefined) {
  const name = artist?.trim().replace(/\s+/g, " ")
    // Some collections attach a nationality/lifespan after the painter's name.
    // Strip that data only when the trailing parentheses contain an explicit lifespan.
    .replace(/\s*\((?:[\p{L} .'-]+,\s*)?[12]\d{3}\s*[-–—]\s*[12]\d{3}\s*\)$/u, "");
  return !name || /^(?:(?:artist\s+)?unknown(?:\s+artist)?|anonymous|unidentified(?:\s+artist)?)$/i.test(name)
    ? null : name;
}

export function painterIdOf(artist: string | null | undefined) {
  // Use the museum's actual name, not a transliterated slug (which can collide).
  const name = painterName(artist);
  const normalized = name?.normalize("NFC").toLocaleLowerCase("en")
    .replace(/(\p{L})[-‐‑–—](?=\p{L})/gu, "$1 ")
    .slice(0, FILTER_LENGTH.painter);
  // Escape the special values without misclassifying genuine names.
  return normalized ? (normalized === "all" || normalized.startsWith("~") ? "~" + normalized : normalized) : NO_ARTIST;
}

export function galleryQuery(params: URLSearchParams): GalleryQuery {
  const result: GalleryQuery = {};
  for (const key of FILTER_KEYS) {
    const values = params.getAll(key);
    if (values.length === 1) result[key] = values[0];
  }
  return result;
}

export function galleryParams(filters: GalleryFilters) {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) if (filters[key] !== DEFAULT_FILTERS[key]) params.set(key, filters[key]);
  return params;
}

export function hasGalleryFilters(filters: GalleryFilters) {
  return FILTER_KEYS.some((key) => filters[key] !== DEFAULT_FILTERS[key]);
}

export function filterGallery<T extends FilterablePainting>(paintings: readonly T[], query: GalleryQuery) {
  const indexed = paintings.map((painting) => ({
    painting,
    source: sourceIdOf(painting),
    painter: painterIdOf(painting.artist),
    period: periodsOf(painting.date),
  }));
  const counts: Record<GalleryFilter, Map<string, SourceFacet>> = {
    source: new Map(), painter: new Map(), period: new Map(),
  };
  const names = (item: typeof indexed[number]) => ({
    source: [[item.source, item.painting.sourceName]],
    painter: [[item.painter, painterName(item.painting.artist) ?? "Unknown painter"]],
    period: item.period.map((period) => [period, periodName(period)]),
  });
  const facetsByPainting = indexed.map((item) => {
    const namesByKey = names(item);
    for (const key of FILTER_KEYS) for (const [id, name] of namesByKey[key]) {
      if (id !== undefined && name !== undefined && !counts[key].has(id)) counts[key].set(id, { id, name, count: 0 });
    }
    return namesByKey;
  });
  const filters = { ...DEFAULT_FILTERS };
  for (const key of FILTER_KEYS) {
    const value = query[key];
    if (typeof value === "string" && value.length <= FILTER_LENGTH[key] && counts[key].has(value)) filters[key] = value;
  }

  const allCounts: Record<GalleryFilter, number> = { source: 0, painter: 0, period: 0 };
  const matching = indexed.filter((item, index) => {
    const mismatch = FILTER_KEYS.filter((key) => filters[key] !== DEFAULT_FILTERS[key]
      && (key === "period" ? !item.period.includes(filters.period) : item[key] !== filters[key]));
    // Each count represents choosing that option with the OTHER filters unchanged.
    for (const key of FILTER_KEYS) if (mismatch.length === 0 || (mismatch.length === 1 && mismatch[0] === key)) {
      allCounts[key]++;
      for (const [id] of facetsByPainting[index]![key]) {
        const facet = id === undefined ? undefined : counts[key].get(id);
        if (facet) facet.count++;
      }
    }
    return mismatch.length === 0;
  }).map((item) => item.painting);
  const alpha = (a: SourceFacet, b: SourceFacet) => a.name.localeCompare(b.name, "en");
  const periodOrder = (a: SourceFacet, b: SourceFacet) => (Number(a.id) || 100) - (Number(b.id) || 100);
  const facets: GalleryFacets = {
    source: [...counts.source.values()].sort(alpha),
    painter: [...counts.painter.values()].sort((a, b) => Number(a.id === NO_ARTIST) - Number(b.id === NO_ARTIST) || alpha(a, b)),
    period: [...counts.period.values()].sort(periodOrder),
  };
  return { matching, facets, filters, allCounts };
}
