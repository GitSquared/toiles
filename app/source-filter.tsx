"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  DEFAULT_FILTERS,
  filterHref,
  hasGalleryFilters,
  type GalleryFacets,
  type GalleryFilters,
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

function FacetSelect({ label, dimension, choices, current, total }: {
  label: string;
  dimension: "painter" | "period";
  choices: SourceFacet[];
  current: string;
  total: number;
}) {
  return (
    <label className="facet-select">
      <span>{label}</span>
      <select name={dimension} aria-label={label} defaultValue={current}>
        <option value="all">{`All ${label.toLowerCase()}s (${total})`}</option>
        {choices.map(({ id, name, count }) => (
          <option key={id} value={id} disabled={count === 0 && id !== current}>{name} ({count})</option>
        ))}
      </select>
    </label>
  );
}

export function SourceFilterBar({ facets, filters, allCounts }: {
  facets: GalleryFacets;
  filters: GalleryFilters;
  allCounts: Record<keyof GalleryFilters, number>;
}) {
  const router = useRouter();
  if (facets.source.length === 0) return null;

  return (
    <nav className="filters" aria-label="Filter paintings">
      <div className="gallery-facet">
        <p className="facet-label" id="gallery-facet-label">Gallery</p>
        <ul aria-labelledby="gallery-facet-label">
          <li>
            <Link
              className="filter"
              href={filterHref({ ...filters, source: DEFAULT_FILTERS.source })}
              aria-current={filters.source === DEFAULT_FILTERS.source ? "true" : undefined}
              prefetch={false}
            >
              <span className="museum-mark" aria-hidden="true">✦</span>
              <span className="filter-name">All galleries</span>
              <span className="filter-count">{allCounts.source}</span>
            </Link>
          </li>
          {facets.source.map((facet) => {
            const current = filters.source === facet.id;
            const body = (
              <>
                <MuseumMark sourceId={facet.id} name={facet.name} />
                <span className="filter-name">{facet.name}</span>
                <span className="filter-count">{facet.count}</span>
              </>
            );
            return (
              <li key={facet.id}>
                {facet.count === 0 && !current ? (
                  <span className="filter" aria-disabled="true">{body}</span>
                ) : (
                  <Link className="filter" href={filterHref({ ...filters, source: facet.id })}
                    aria-current={current ? "true" : undefined} prefetch={false}>{body}</Link>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <form className="facet-form" action="/" method="get" aria-label="Painter and period" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        router.push(filterHref({ ...filters, painter: String(data.get("painter") ?? "all"), period: String(data.get("period") ?? "all") }));
      }}>
        {filters.source !== "all" && <input type="hidden" name="source" value={filters.source} />}
        <FacetSelect label="Painter" dimension="painter" choices={facets.painter} current={filters.painter} total={allCounts.painter} />
        <FacetSelect label="Period" dimension="period" choices={facets.period} current={filters.period} total={allCounts.period} />
        <button className="filter facet-apply" type="submit">Apply filters</button>
        {hasGalleryFilters(filters) && <Link className="facet-clear" href="/" prefetch={false}>Clear filters</Link>}
      </form>
    </nav>
  );
}
