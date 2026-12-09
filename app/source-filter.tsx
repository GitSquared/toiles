"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  ALL_SOURCES,
  activeSource,
  filterHref,
  filterPaintings,
  sourceFacets,
} from "../lib/gallery-filter";
import { MUSEUM_MARKS, museumInitials } from "../lib/museum-marks";
import type { Painting } from "../lib/paintings";

// A small round badge for a source. Only a museum-hosted icon listed in
// MUSEUM_MARKS is ever requested; if it is missing, slow or fails to load, the
// accessible initials fallback shows instead. The badge is decorative because
// the museum name sits beside it as real text.
function MuseumMark({ sourceId, name }: { sourceId: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const iconUrl = MUSEUM_MARKS[sourceId]?.iconUrl;
  return (
    <span className="museum-mark" aria-hidden="true">
      {iconUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={iconUrl}
          alt=""
          width={24}
          height={24}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{museumInitials(name)}</span>
      )}
    </span>
  );
}

export function SourceFilterBar({ paintings }: { paintings: Painting[] }) {
  const queried = useSearchParams().get("source");
  const facets = sourceFacets(paintings);
  if (facets.length === 0) return null;
  const current = activeSource(queried, facets);

  return (
    <nav className="filters" aria-label="Filter paintings by museum">
      <ul>
        <li>
          <Link
            className="filter"
            href={filterHref(ALL_SOURCES)}
            aria-current={current === ALL_SOURCES ? "true" : undefined}
          >
            <span className="museum-mark" aria-hidden="true">✦</span>
            <span className="filter-name">All sources</span>
            <span className="filter-count">{paintings.length}</span>
          </Link>
        </li>
        {facets.map((facet) => (
          <li key={facet.id}>
            <Link
              className="filter"
              href={filterHref(facet.id)}
              aria-current={current === facet.id ? "true" : undefined}
            >
              <MuseumMark sourceId={facet.id} name={facet.name} />
              <span className="filter-name">{facet.name}</span>
              <span className="filter-count">{facet.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// The count follows the same query state as the filter, so it always describes
// what is actually on the walls.
export function CollectionCount({ paintings }: { paintings: Painting[] }) {
  const queried = useSearchParams().get("source");
  const facets = sourceFacets(paintings);
  const visible = filterPaintings(paintings, activeSource(queried, facets)).length;
  if (visible === 0) return null;
  return (
    <p className="eyebrow collection-count">
      {visible} {visible === 1 ? "painting" : "paintings"}
    </p>
  );
}
