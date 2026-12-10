"use client";

import * as Popover from "@radix-ui/react-popover";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { DEFAULT_FILTERS, FILTER_KEYS, filterHref, type GalleryFilter, type GalleryFacets, type GalleryFilters, type SourceFacet } from "../lib/gallery-filter";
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

const label: Record<GalleryFilter, string> = { source: "Gallery", painter: "Painter", period: "Period" };
const all: Record<GalleryFilter, string> = { source: "All galleries", painter: "All painters", period: "All periods" };
const countActive = (value: GalleryFilters) => FILTER_KEYS.filter((key) => value[key] !== "all").length;
const searchKey = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

// The gallery remounts on a filtered route. Radix restores ordinary close
// focus; this restores it to the replacement trigger after Apply.
let appliedFocus: { href: string; until: number } | null = null;

function Icon({ type }: { type: "filter" | "search" | "back" | "next" }) {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true">
    {type === "search" ? <><circle cx="8.5" cy="8.5" r="4.5" /><path d="m12 12 4 4" /></>
      : <path d={type === "filter" ? "M3 5.5h14m-11 4.5h8m-5 4.5h2" : type === "back" ? "m12 5-5 5 5 5" : "m8 5 5 5-5 5"} />}
  </svg>;
}

export function SourceFilterBar({ facets, filters, allCounts }: {
  facets: GalleryFacets; filters: GalleryFilters; allCounts: Record<GalleryFilter, number>;
}) {
  const router = useRouter();
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [dimension, setDimension] = useState<GalleryFilter | null>(null);
  const [search, setSearch] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rows = useRef<Partial<Record<GalleryFilter, HTMLButtonElement | null>>>({});
  const scroll = useRef<HTMLDivElement>(null);
  const lastFacet = useRef<GalleryFilter | null>(null);
  const effective = countActive(filters);
  const changed = FILTER_KEYS.some((key) => draft[key] !== filters[key]);

  useEffect(() => {
    if (appliedFocus && appliedFocus.until > Date.now() && appliedFocus.href === filterHref(filters)) {
      trigger.current?.focus({ preventScroll: true });
      appliedFocus = null;
    }
  }, [filters]);

  useEffect(() => {
    if (!open) return;
    if (scroll.current) scroll.current.scrollTop = 0;
    const returnRow = !dimension && lastFacet.current ? rows.current[lastFacet.current] : null;
    (returnRow || heading.current)?.focus({ preventScroll: true });
  }, [dimension, open]);

  function onOpenChange(next: boolean) {
    if (next) {
      setDraft(filters);
      setSearch("");
      setDimension(null);
      lastFacet.current = null;
    }
    setOpen(next);
  }
  function browse(key: GalleryFilter | null) {
    if (key) lastFacet.current = key;
    setSearch("");
    setDimension(key);
  }
  function apply() {
    const href = filterHref(draft);
    appliedFocus = { href, until: Date.now() + 10_000 };
    setOpen(false);
    router.push(href, { scroll: false });
  }
  function clear() {
    lastFacet.current = null;
    setDraft({ ...DEFAULT_FILTERS });
    browse(null);
    heading.current?.focus({ preventScroll: true });
  }
  const query = searchKey(search);
  const name = (key: GalleryFilter) => facets[key].find(({ id }) => id === draft[key])?.name;
  const options = (key: GalleryFilter) => [{ id: "all", name: all[key], count: allCounts[key] }, ...facets[key]]
    .filter((item) => searchKey(item.name).includes(query));

  function renderOption(key: GalleryFilter, item: SourceFacet, showGroup: boolean) {
    const chosen = draft[key] === item.id;
    // Counts describe the server-applied filters, not unstaged combinations.
    const countFresh = FILTER_KEYS.every((other) => other === key || draft[other] === filters[other]);
    return <li key={`${key}:${item.id}`}>
      <button type="button" className="facet-row" aria-pressed={chosen}
        onClick={() => setDraft((current) => ({ ...current, [key]: item.id }))}>
        {key === "source" && item.id !== "all" && <MuseumMark sourceId={item.id} name={item.name} />}
        <span className="facet-row-label">{item.name}{showGroup && <small>{label[key]}</small>}</span>
        {countFresh && <span className="facet-count">{item.count}</span>}
        <span className="facet-check" aria-hidden="true">{chosen ? "✓" : null}</span>
      </button>
    </li>;
  }

  if (!facets.source.length) return null;
  const results = dimension ? options(dimension).map((item) => renderOption(dimension, item, false))
    : query ? FILTER_KEYS.flatMap((key) => options(key).map((item) => renderOption(key, item, true))) : null;

  return <div className="filter-toolbar">
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button type="button" className="filter-trigger" ref={trigger}
          aria-label={effective ? `Filter, ${effective} active` : "Filter"}>
          <Icon type="filter" /> Filter {effective > 0 && <span className="filter-badge" aria-hidden="true">{effective}</span>}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="filter-panel" align="start" sideOffset={8} collisionPadding={16} aria-labelledby={headingId}
          onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus({ preventScroll: true }); }}>
          <div className="filter-panel-head">
            <h3 ref={heading} id={headingId} tabIndex={-1}>Filters ({countActive(draft)})</h3>
            <button type="button" className="filter-clear" onClick={clear} disabled={!countActive(draft)}>Clear</button>
            <button type="button" className="filter-apply" onClick={apply} disabled={!changed}>Apply</button>
          </div>
          {dimension && <button type="button" className="facet-back" onClick={() => browse(null)} aria-label="Back to all filters">
            <Icon type="back" /> {label[dimension]}
          </button>}
          <label className="facet-search">
            <Icon type="search" />
            <input value={search} type="search" autoComplete="off"
              aria-label={dimension ? `Search ${label[dimension].toLowerCase()} options` : "Search filters"}
              placeholder={dimension ? `Search ${all[dimension].slice(4)}…` : "Search filters…"}
              onChange={(event) => setSearch(event.currentTarget.value)} />
          </label>
          <div ref={scroll} className="facet-scroll">
            {results ? results.length ? <ul className="facet-list">{results}</ul>
              : <p className="facet-empty" role="status">No matching filter options.</p>
              : <ul className="facet-list">{FILTER_KEYS.map((key) => (
                  <li key={key}><button type="button" className="facet-row" ref={(node) => { rows.current[key] = node; }}
                    onClick={() => browse(key)}>
                    <span className="facet-row-label">{label[key]}</span>
                    {name(key) && <small className="facet-selected">{name(key)}</small>} <Icon type="next" />
                  </button></li>
                ))}</ul>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
