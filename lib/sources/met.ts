import { metadataSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import {
  SOURCES, SOURCE_PAGE_SIZE, boundedText, fetchSourceJson, paintingId, type SourceAdapter,
} from "./source";

const TOPICS = ["landscape", "seascape", "forest", "mountain", "harbor", "garden", "sky"];
const SEARCH = "https://collectionapi.metmuseum.org/public/collection/v1.1/search";
const OBJECTS = "https://collectionapi.metmuseum.org/public/collection/v1/objects";
const DETAIL_CONCURRENCY = 6;

type MetRecord = Record<string, unknown>;

function isRemoteId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

// Open Access is the Met's public-domain program; a record must be explicitly
// flagged public domain, be classified as a Painting, and carry a web image
// from the documented image host. Museum metadata decides eligibility.
export function asMetCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as MetRecord;
  if (item.isPublicDomain !== true) return null;
  if (item.classification !== "Paintings") return null;
  if (!isRemoteId(item.objectID)) return null;
  if (typeof item.primaryImageSmall !== "string" || !SOURCES.met.imageUrl(item.primaryImageSmall)) return null;
  // The Met exposes structured tags; they are the subject evidence. A tag
  // naming a person wins over one naming a landscape.
  const tags = Array.isArray(item.tags)
    ? item.tags.map((tag) => boundedText((tag as { term?: unknown } | null)?.term, 120)).filter(Boolean)
    : [];
  const result = metadataSchema.safeParse({
    id: paintingId("met", item.objectID),
    title: boundedText(item.title, 300),
    artist: boundedText(item.artistDisplayName, 500),
    date: boundedText(item.objectDate, 120),
    sourceName: SOURCES.met.sourceName,
    sourceUrl: item.objectURL,
    creditLine: boundedText(item.creditLine, 700),
    license: "CC0",
    // The Met's object API does not report image pixel size; the store fills
    // width and height from the decoded asset.
    width: null,
    height: null,
    subject: classifySubject(boundedText(item.title, 300), ...tags),
  });
  const originalImage = typeof item.primaryImage === "string" && SOURCES.met.originalUrl?.(item.primaryImage)
    && new URL(item.primaryImage).pathname.replace("/original/", "/web-large/") === new URL(item.primaryImageSmall).pathname
    ? item.primaryImage : undefined;
  return result.success ? { ...result.data, upstreamImage: item.primaryImageSmall, originalImage } : null;
}

async function fetchRecord(objectId: number): Promise<unknown | null> {
  try {
    return await fetchSourceJson(new URL(`${OBJECTS}/${objectId}`));
  } catch {
    // One unavailable record must not discard the rest of the page.
    console.warn("Toiles skipped an unavailable Met record", objectId);
    return null;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let index = 0; index < items.length; index += limit) {
    results.push(...await Promise.all(items.slice(index, index + limit).map(run)));
  }
  return results;
}

export const met: SourceAdapter = {
  id: "met",
  rules: SOURCES.met,

  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    const topic = TOPICS[dayIndex % TOPICS.length];
    const round = Math.floor(dayIndex / TOPICS.length) % 4;
    const search = new URL(SEARCH);
    search.search = new URLSearchParams({
      isPublicDomain: "true", hasImages: "true", q: topic, medium: "Paintings",
      limit: String(SOURCE_PAGE_SIZE), offset: String(round * SOURCE_PAGE_SIZE),
    }).toString();
    const parsed = await fetchSourceJson(search) as { objectIDs?: unknown } | null;
    if (!parsed || !Array.isArray(parsed.objectIDs)) throw new Error("Unexpected Met catalog");
    const ids = parsed.objectIDs.filter(isRemoteId).slice(0, SOURCE_PAGE_SIZE);
    const records = await mapLimit(ids, DETAIL_CONCURRENCY, fetchRecord);
    const byId = new Map<string, Candidate>();
    for (const record of records) {
      const candidate = asMetCandidate(record);
      if (candidate) byId.set(candidate.id, candidate);
    }
    return [...byId.values()];
  },

  async fetchById(remoteId) {
    if (!/^[1-9][0-9]{0,11}$/.test(remoteId)) return null;
    return asMetCandidate(await fetchRecord(Number(remoteId)));
  },
};
