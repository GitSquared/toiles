import finnishNationalGallery from "../../data/finnish-national-gallery.json";
// Source adapters are the only way artwork enters a Toiles catalog. Everything
// shared between them lives here: the rights rules a source must satisfy, the
// source-qualified identifier it contributes, and the bounded readers that keep
// a museum response from growing past the byte caps.
//
// The rules are deliberately narrow. A source is trusted only for the page and
// image origins its own open-access program documents, and the page and image
// must be exactly the shape the adapter expects. A source-qualified id
// (`<source>-<remoteId>`) is the stable identity of an artwork, so a work keeps
// the same id even after a re-collection.
import type { Candidate } from "../paintings";

export type SourceId = "cma" | "met" | "nga" | "rijks" | "staedel" | "wellcome" | "nms" | "petitpalais" | "saam" | "smk" | "ycba" | "tepapa" | "fng" | "getty";
export const COMMONS_AGENT = "Toiles/0.1 (art catalog; https://github.com/GitSquared)";
export const TE_PAPA_RIGHTS = "No Known Copyright Restrictions";
export const OPEN_LICENSES = ["CC0", "Public Domain Mark 1.0", TE_PAPA_RIGHTS] as const;
export type OpenLicense = typeof OPEN_LICENSES[number];

export interface SourceRules {
  readonly id: SourceId;
  readonly sourceName: string;
  readonly licenses: readonly OpenLicense[];
  /** The human-readable page for a work, e.g. a museum's collection page. */
  readonly sourcePage: (value: string) => boolean;
  /** The origin an open-access image may be downloaded from. */
  readonly imageUrl: (value: string) => boolean;
  readonly originalUrl?: (value: string) => boolean;
}

export interface SourceAdapter {
  readonly id: SourceId;
  readonly rules: SourceRules;
  /** Discover one bounded page of candidates for a collection day. */
  collect(day: string): Promise<Candidate[]>;
  /** Resolve a single source-qualified work, for a bounded one-off batch. */
  fetchById(remoteId: string): Promise<Candidate | null>;
}

export const SOURCE_PAGE_SIZE = 24;
export const MAX_JSON_BYTES = 5 * 1024 * 1024;

function parse(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function plain(url: URL) {
  return !url.search && !url.hash && !url.username && !url.password;
}

const finnishImageUrls = new Set(finnishNationalGallery.map(({ image }) => image));
const finnishImageAllowed = (value: string) => finnishImageUrls.has(value);

function gettyImage(value: string, size: string) {
  const url = parse(value);
  return !!url && url.origin === "https://media.getty.edu" && plain(url)
    && /^\/iiif\/image\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/full\//.exec(url.pathname)?.[0]
      === url.pathname.slice(0, -(`${size}/0/default.jpg`.length))
    && url.pathname.endsWith(`/${size}/0/default.jpg`);
}

// Only documented open-access programs with explicit image-level rights evidence.
export const SOURCES: Record<SourceId, SourceRules> = {
  cma: {
    id: "cma",
    sourceName: "The Cleveland Museum of Art",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://clevelandart.org"
        && /^\/art\/[\w.-]+$/.test(url.pathname) && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://openaccess-cdn.clevelandart.org"
        && /^\/[\w.-]+\/[\w.-]+_(?:print|full)\.jpg$/.test(url.pathname) && plain(url);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://openaccess-cdn.clevelandart.org"
        && /^\/[\w.-]+\/[\w.-]+_web\.jpg$/.test(url.pathname) && plain(url);
    },
  },
  met: {
    id: "met",
    sourceName: "The Metropolitan Museum of Art",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://www.metmuseum.org"
        && /^\/art\/collection\/search\/[1-9][0-9]{0,11}$/.test(url.pathname) && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://images.metmuseum.org"
        && /^\/CRDImages\/[\w.-]+\/original\/[\w.-]+\.jpg$/.test(url.pathname) && plain(url);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://images.metmuseum.org"
        && /^\/CRDImages\/[\w./-]+\.jpg$/.test(url.pathname) && plain(url);
    },
  },
  nga: {
    id: "nga",
    sourceName: "National Gallery of Art (Washington)",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://www.nga.gov"
        && /^\/content\/ngaweb\/Collection\/art-object-page\.[1-9][0-9]{0,11}\.html$/.test(url.pathname)
        && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://api.nga.gov"
        && /^\/iiif\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/full\/max\/0\/default\.jpg$/.test(url.pathname) && plain(url);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://api.nga.gov"
        && /^\/iiif\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/full\/1200,\/0\/default\.jpg$/.test(url.pathname)
        && plain(url);
    },
  },
  rijks: {
    id: "rijks",
    sourceName: "Rijksmuseum",
    licenses: ["Public Domain Mark 1.0", "CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://www.rijksmuseum.nl"
        && /^\/(?:en\/collection|nl\/collectie)\/object\/[\w.-]+--[a-f0-9]{32}$/.test(url.pathname)
        && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://iiif.micr.io"
        && /^\/[A-Za-z0-9]{3,30}\/full\/max\/0\/default\.jpg$/.test(url.pathname) && plain(url);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://iiif.micr.io"
        && /^\/[A-Za-z0-9]{3,30}\/full\/1200,\/0\/default\.jpg$/.test(url.pathname)
        && plain(url);
    },
  },
  staedel: {
    id: "staedel",
    sourceName: "Städel Museum",
    licenses: ["Public Domain Mark 1.0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://sammlung.staedelmuseum.de"
        && /^\/en\/work\/[a-z0-9-]{1,120}$/.test(url.pathname) && plain(url);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://cdn.staedelmuseum.de"
        && /^\/images\/[a-f0-9]{2}\/[a-f0-9]{2}\/[1-9][0-9]{0,11}\/thumb-xl\.jpg$/.test(url.pathname)
        && plain(url);
    },
  },
  wellcome: {
    id: "wellcome",
    sourceName: "Wellcome Collection",
    licenses: ["Public Domain Mark 1.0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://wellcomecollection.org"
        && /^\/works\/[a-z0-9]{8}$/.test(url.pathname) && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://iiif.wellcomecollection.org"
        && /^\/image\/[A-Za-z0-9_-]{1,60}\/full\/full\/0\/default\.jpg$/.test(url.pathname) && plain(url);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://iiif.wellcomecollection.org"
        && /^\/image\/[A-Za-z0-9_-]{1,60}\/full\/1600,\/0\/default\.jpg$/.test(url.pathname)
        && plain(url);
    },
  },
  nms: {
    id: "nms",
    sourceName: "Nationalmuseum Stockholm",
    licenses: ["Public Domain Mark 1.0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://collection.nationalmuseum.se"
        && url.pathname === "/eMuseumPlus/" && !url.hash && !url.username && !url.password
        && /^\?service=ExternalInterface&module=collection&objectId=[1-9][0-9]{0,11}&viewType=detailView$/.test(url.search);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://upload.wikimedia.org" && plain(url)
        && !/%(?:2f|5c)/i.test(url.pathname)
        && /^\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+_-_Nationalmuseum_-_[1-9][0-9]{0,11}\.tif$/.test(url.pathname);
    },
    imageUrl: (value) => {
      const url = parse(value);
      if (!url || !["https://thumb.wikimedia.org", "https://upload.wikimedia.org"].includes(url.origin)
        || !plain(url) || /%(?:2f|5c)/i.test(url.pathname)) return false;
      const match = /^\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+_-_Nationalmuseum_-_[1-9][0-9]{0,11}\.tif)\/lossy-page1-1280px-([^/]+)\.jpg$/.exec(url.pathname);
      return !!match && match[1] === match[2];
    },
  },
  petitpalais: {
    id: "petitpalais",
    sourceName: "Petit Palais (Paris Musées)",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://www.parismuseescollections.paris.fr"
        && /^\/fr\/petit-palais\/oeuvres\/[a-z0-9-]{1,140}$/.test(url.pathname) && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://upload.wikimedia.org" && plain(url)
        && !/%(?:2f|5c)/i.test(url.pathname) && /^\/wikipedia\/commons\/[a-f0-9]\/[a-f0-9]{2}\/[A-Za-z0-9_.%()-]+\.jpg$/.test(url.pathname);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://thumb.wikimedia.org"
        && !/%(?:2f|5c)/i.test(url.pathname)
        && /^\/wikipedia\/commons\/thumb\/[a-f0-9]\/[a-f0-9]{2}\/([A-Za-z0-9_.%()-]+\.jpg)\/1280px-\1$/.test(url.pathname)
        && plain(url);
    },
  },
  saam: {
    id: "saam",
    sourceName: "Smithsonian American Art Museum",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://americanart.si.edu"
        && url.pathname === "/collections/search/artwork/" && !url.hash && !url.username && !url.password
        && /^\?id=[1-9][0-9]{0,11}$/.test(url.search);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://ids.si.edu"
        && url.pathname === "/ids/deliveryService" && !url.hash && !url.username && !url.password
        && /^\?id=SAAM-[A-Za-z0-9._-]{1,60}$/.test(url.search);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://ids.si.edu"
        && url.pathname === "/ids/deliveryService" && !url.hash && !url.username && !url.password
        && /^\?id=SAAM-[A-Za-z0-9._-]{1,60}&max=1280$/.test(url.search);
    },
  },
  smk: {
    id: "smk",
    sourceName: "SMK – National Gallery of Denmark",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://open.smk.dk"
        && /^\/artwork\/image\/KMS[1-9][0-9]{0,6}$/.test(url.pathname) && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://upload.wikimedia.org" && plain(url)
        && !/%(?:2f|5c)/i.test(url.pathname) && /^\/wikipedia\/commons\/[a-f0-9]\/[a-f0-9]{2}\/[A-Za-z0-9_.%()-]+%2C_KMS[1-9][0-9]{0,6}%2C_Statens_Museum_for_Kunst\.jpg$/.test(url.pathname);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://thumb.wikimedia.org"
        && !/%(?:2f|5c)/i.test(url.pathname)
        && /^\/wikipedia\/commons\/thumb\/[a-f0-9]\/[a-f0-9]{2}\/([A-Za-z0-9_.%()-]+%2C_KMS[1-9][0-9]{0,6}%2C_Statens_Museum_for_Kunst\.jpg)\/1280px-\1$/.test(url.pathname)
        && plain(url);
    },
  },
  getty: {
    id: "getty",
    sourceName: "J. Paul Getty Museum",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://www.getty.edu"
        && /^\/art\/collection\/object\/[0-9A-Z]{6}$/.test(url.pathname) && plain(url);
    },
    imageUrl: (value) => gettyImage(value, "1200,"),
    originalUrl: (value) => gettyImage(value, "4096,"),
  },
  tepapa: {
    id: "tepapa",
    sourceName: "Museum of New Zealand Te Papa Tongarewa",
    licenses: [TE_PAPA_RIGHTS],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://collections.tepapa.govt.nz"
        && /^\/object\/[1-9][0-9]{0,11}$/.test(url.pathname) && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://iiif.tepapa.govt.nz" && plain(url)
        && /^\/iiif\/2\/[1-9][0-9]{0,11}\/info\.json$/.test(url.pathname);
    },
    imageUrl: (value) => {
      const url = parse(value);
      // The exact bucket is the museum's public media service's redirect target.
      return !!url && url.origin === "https://co3-api-mediastorage.s3.ap-southeast-2.amazonaws.com"
        && /^\/[1-9][0-9]{0,11}\/preview$/.test(url.pathname) && plain(url);
    },
  },
  fng: {
    id: "fng",
    sourceName: "Finnish National Gallery",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://www.kansallisgalleria.fi"
        && /^\/en\/object\/[1-9][0-9]{0,11}$/.test(url.pathname) && plain(url);
    },
    imageUrl: finnishImageAllowed,
    originalUrl: finnishImageAllowed,
  },
  ycba: {
    id: "ycba",
    sourceName: "Yale Center for British Art",
    licenses: ["CC0"],
    sourcePage: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://collections.britishart.yale.edu"
        && /^\/catalog\/tms:[1-9][0-9]{0,11}$/.test(url.pathname) && plain(url);
    },
    originalUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://images.collections.yale.edu"
        && /^\/iiif\/2\/ycba:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/full\/full\/0\/default\.jpg$/.test(url.pathname)
        && plain(url);
    },
    imageUrl: (value) => {
      const url = parse(value);
      return !!url && url.origin === "https://images.collections.yale.edu"
        && /^\/iiif\/2\/ycba:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/full\/!1600,1600\/0\/default\.jpg$/.test(url.pathname)
        && plain(url);
    },
  },
};

export function sourceForId(id: string): SourceRules | null {
  const prefix = id.split("-", 1)[0] as SourceId;
  return SOURCES[prefix] ?? null;
}

/** The stable, source-qualified id the catalog stores for a work. */
export function paintingId(source: SourceId, remoteId: string | number): string {
  return `${source}-${remoteId}`;
}

/** An image URL is acceptable when at least one adapter documents its origin. */
export function sourceImageAllowed(value: string): boolean {
  return Object.values(SOURCES).some((rules) => rules.imageUrl(value));
}

export function boundedText(value: unknown, length: number) {
  return typeof value === "string" ? value.trim().slice(0, length) || null : null;
}

export function dimension(value: unknown) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= 20_000 ? n : null;
}

export async function fetchSourceJson(
  url: URL,
  media: "application/json" | "application/ld+json" = "application/json",
  userAgent?: string,
): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: media, ...(userAgent ? { "User-Agent": userAgent } : {}) }, signal: AbortSignal.timeout(10_000), redirect: "error",
  });
  const type = response.headers.get("content-type")?.split(";", 1)[0].trim();
  if (type !== media && !(media === "application/json" && type === "application/ld+json")) {
    throw new Error("Source did not return JSON");
  }
  return JSON.parse(new TextDecoder().decode(await readLimited(response, MAX_JSON_BYTES)));
}

export async function readLimited(response: Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxBytes) {
    throw new Error(`Source response unavailable or too large (${response.status})`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("Source response exceeds size limit");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
