import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import { boundedText, fetchSourceJson, paintingId, SOURCE_PAGE_SIZE, SOURCES, type SourceAdapter } from "./source";

const API = "https://api.wellcomecollection.org/catalogue/v2/";
const WORK = /^[a-z0-9]{8}$/;
const PAINTING_GENRE = "nns7bsba";
const SOURCE_FIELDS = "source.contributors,source.genres,source.subjects";
const PUBLIC_DOMAIN = new Set([
  "https://creativecommons.org/share-your-work/public-domain/pdm/",
  "https://creativecommons.org/publicdomain/mark/1.0/",
]);
const TOPICS = ["landscape", "seascape", "forest", "mountain", "river", "shore"];
const MAX_SEED_ASSETS = 3;

type Fields = Record<string, unknown>;
const fields = (value: unknown) => value && typeof value === "object" ? value as Fields : {};
const nodes = (value: unknown): Fields[] => Array.isArray(value) ? value.map(fields) : [];
const workId = (value: unknown): value is string => typeof value === "string" && WORK.test(value);

function rights(location: Fields) {
  const license = fields(location.license);
  return license.id === "pdm" && typeof license.url === "string" && PUBLIC_DOMAIN.has(license.url)
    && nodes(location.accessConditions).some((condition) => fields(condition.method).id === "view-online"
      && fields(condition.status).id === "open");
}

export function asWellcomeCandidate(value: unknown, expectedWork?: string, date?: string | null): Candidate | null {
  const image = fields(value);
  const work = fields(image.source);
  if (image.type !== "Image" || work.type !== "Work" || !workId(work.id)
    || (expectedWork && work.id !== expectedWork)
    || !nodes(work.genres).some((genre) => nodes(genre.concepts).some(({ id }) => id === PAINTING_GENRE))) return null;

  const locations = nodes(image.locations).filter((location) => fields(location.locationType).id === "iiif-image");
  const open = locations.find((location) => {
    if (typeof location.url !== "string"
      || !/^https:\/\/iiif\.wellcomecollection\.org\/image\/[A-Za-z0-9_-]{1,60}\/info\.json$/.test(location.url)) return false;
    return locations.filter((other) => other.url === location.url).every(rights);
  });
  if (!open || typeof open.url !== "string") return null;
  const title = boundedText(work.title, 300);
  const contributors = nodes(work.contributors);
  const primary = contributors.filter((contribution) => contribution.primary === true);
  const names = (primary.length ? primary : contributors).map((contribution) => boundedText(fields(contribution.agent).label, 230))
    .filter((name): name is string => !!name);
  const keywords = nodes(work.subjects).map((subject) => boundedText(subject.label, 150));
  const parsed = candidateSchema.safeParse({
    id: paintingId("wellcome", work.id),
    title,
    artist: boundedText([...new Set(names)].join("; "), 500),
    date: boundedText(date, 120),
    sourceName: SOURCES.wellcome.sourceName,
    sourceUrl: `https://wellcomecollection.org/works/${work.id}`,
    creditLine: boundedText(open.credit, 700) ?? "Wellcome Collection",
    license: "Public Domain Mark 1.0",
    width: null,
    height: null,
    subject: classifySubject(title, ...keywords),
    originalImage: open.url.replace(/\/info\.json$/, "/full/full/0/default.jpg"),
    upstreamImage: open.url.replace(/\/info\.json$/, "/full/1600,/0/default.jpg"),
  });
  return parsed.success ? parsed.data : null;
}

function imageUrl(path: string) {
  const url = new URL(path, API);
  url.searchParams.set("include", SOURCE_FIELDS);
  return url;
}

export const wellcome: SourceAdapter = {
  id: "wellcome",
  rules: SOURCES.wellcome,

  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    const week = Math.floor(dayIndex / 7);
    const search = imageUrl("images");
    search.searchParams.set("query", TOPICS[(dayIndex + 2 * week) % TOPICS.length]!);
    search.searchParams.set("source.genres", PAINTING_GENRE);
    search.searchParams.set("locations.license", "pdm");
    search.searchParams.set("pageSize", String(SOURCE_PAGE_SIZE));
    const first = fields(await fetchSourceJson(search));
    if (!Array.isArray(first.results)) throw new Error("Unexpected Wellcome search response");
    const pages = typeof first.totalPages === "number" && Number.isSafeInteger(first.totalPages) ? first.totalPages : 0;
    const page = pages > 1 ? 1 + week % Math.min(pages, 25) : 1;
    if (page > 1) search.searchParams.set("page", String(page));
    const results = page === 1 ? first.results : fields(await fetchSourceJson(search)).results;
    if (!Array.isArray(results)) throw new Error("Unexpected Wellcome page response");
    const unique = new Map<string, Candidate>();
    for (const raw of results.slice(0, SOURCE_PAGE_SIZE)) {
      const item = asWellcomeCandidate(raw);
      if (item && !unique.has(item.id)) unique.set(item.id, item);
    }
    return [...unique.values()];
  },

  async fetchById(remoteId) {
    if (!workId(remoteId)) return null;
    try {
      const url = new URL(`works/${remoteId}`, API);
      url.searchParams.set("include", "images,production");
      const work = fields(await fetchSourceJson(url));
      if (work.id !== remoteId || work.type !== "Work") return null;
      const date = nodes(nodes(work.production)[0]?.dates)[0]?.label;
      const ids = nodes(work.images).map(({ id }) => id).filter(workId).slice(0, MAX_SEED_ASSETS);
      const results = await Promise.allSettled(ids.map(async (id) => {
        const image = fields(await fetchSourceJson(imageUrl(`images/${id}`)));
        return image.id === id ? asWellcomeCandidate(image, remoteId, typeof date === "string" ? date : null) : null;
      }));
      for (const result of results) if (result.status === "fulfilled" && result.value) return result.value;
      return null;
    } catch {
      return null;
    }
  },
};
