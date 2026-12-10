"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ALL_SOURCES,
  filterHref,
  type SourceFacet,
} from "../lib/gallery-filter";
import { museumMark, museumInitials } from "../lib/museum-marks";

// The badge is decorative because the museum's full name sits beside it.
function MuseumMark({ sourceId, name }: { sourceId: string; name: string }) {
  const [image, setImage] = useState<"loading" | "ready" | "failed">("loading");
  const mark = museumMark(sourceId);
  const initials = mark?.monogram ?? museumInitials(name);
  return (
    <span className="museum-mark" aria-hidden="true">
      {image !== "ready" && <span className="museum-monogram">{initials}</span>}
      {mark?.iconPath && image !== "failed" && (
        // These icon PNGs already match the maximum displayed size at 3×.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={mark.iconPath}
          alt=""
          width={24}
          height={24}
          className={image === "ready" ? undefined : "museum-icon-loading"}
          decoding="async"
          onLoad={() => setImage("ready")}
          onError={() => setImage("failed")}
        />
      )}
    </span>
  );
}

export function SourceFilterBar({
  facets, current, total,
}: { facets: SourceFacet[]; current: string; total: number }) {
  if (facets.length === 0) return null;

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
            <span className="filter-count">{total}</span>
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
