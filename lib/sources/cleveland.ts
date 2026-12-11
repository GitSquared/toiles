import { MAX_IMAGE_BYTES, metadataSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import {
  SOURCES, SOURCE_PAGE_SIZE, boundedText, dimension, fetchSourceJson, paintingId,
  type SourceAdapter,
} from "./source";

const TOPICS = ["landscape", "seascape", "forest", "mountain", "river", "garden", "sky"];
const ORIGIN = "https://openaccess-api.clevelandart.org";
const DRAWING_PAGE_SIZE = 8;
const PAINTING_PAGE_SIZE = SOURCE_PAGE_SIZE - DRAWING_PAGE_SIZE;
const PAINTED_PAPER = /\b(?:watercolou?r|aquarelle|gouache|ink|wash)\b/i;

type ClevelandRecord = Record<string, unknown> & {
  creators?: Array<{ description?: unknown; role?: unknown }>;
  images?: { web?: { url?: unknown; width?: unknown; height?: unknown; filesize?: unknown }; print?: { url?: unknown }; full?: { url?: unknown } };
};

// The Cleveland API must mark the record CC0. Its Drawing category also
// includes watercolor, gouache and ink works on paper; visual curation still
// decides whether a candidate belongs in the gallery.
export function asClevelandCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as ClevelandRecord;
  if (item.share_license_status !== "CC0") return null;
  if (item.type !== "Painting" && !(item.type === "Drawing"
    && typeof item.technique === "string" && PAINTED_PAPER.test(item.technique))) return null;
  if (typeof item.id !== "number" || !Number.isSafeInteger(item.id) || item.id <= 0) return null;
  const image = item.images?.web;
  if (typeof image?.url !== "string" || !SOURCES.cma.imageUrl(image.url)) return null;
  if (image.filesize != null && Number(image.filesize) > MAX_IMAGE_BYTES) return null;
  const credits = Array.isArray(item.creators)
    ? item.creators.map((creator) => boundedText(creator?.description, 230)).filter(Boolean).join("; ")
    : null;
  const result = metadataSchema.safeParse({
    id: paintingId("cma", item.id),
    title: boundedText(item.title, 300),
    artist: boundedText(credits, 500),
    date: boundedText(item.creation_date, 120),
    sourceName: SOURCES.cma.sourceName,
    sourceUrl: item.url,
    creditLine: boundedText(item.creditline, 700),
    license: "CC0",
    width: dimension(image.width),
    height: dimension(image.height),
    // Cleveland exposes no structured subject field, so the conservative
    // textual allowlist reads the museum's own title.
    subject: classifySubject(boundedText(item.title, 300)),
  });
  const preview = new URL(image.url).pathname;
  const originalImage = [item.images?.full?.url, item.images?.print?.url].find((url): url is string =>
    typeof url === "string" && SOURCES.cma.originalUrl?.(url) === true
    && new URL(url).pathname.replace(/_(?:full|print)\.jpg$/, "_web.jpg") === preview);
  return result.success ? { ...result.data, upstreamImage: image.url, originalImage } : null;
}

async function readClevelandJson(url: URL): Promise<Record<string, unknown>> {
  const parsed = await fetchSourceJson(url);
  if (!parsed || typeof parsed !== "object") throw new Error("Unexpected Cleveland response");
  return parsed as Record<string, unknown>;
}

export const cleveland: SourceAdapter = {
  id: "cma",
  rules: SOURCES.cma,

  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    const topic = TOPICS[dayIndex % TOPICS.length];
    const round = Math.floor(dayIndex / TOPICS.length) % 4;
    async function page(type: "Painting" | "Drawing", limit: number) {
      const url = new URL(`${ORIGIN}/api/artworks/`);
      url.search = new URLSearchParams({
        type, cc0: "1", has_image: "1", q: topic,
        limit: String(limit), skip: String(round * limit),
      }).toString();
      const parsed = await readClevelandJson(url);
      if (!Array.isArray(parsed.data)) throw new Error("Unexpected Cleveland catalog");
      return parsed.data.slice(0, limit);
    }
    const [paintings, drawings] = await Promise.allSettled([
      page("Painting", PAINTING_PAGE_SIZE),
      page("Drawing", DRAWING_PAGE_SIZE),
    ]);
    if (paintings.status === "rejected" && drawings.status === "rejected") throw paintings.reason;
    const byId = new Map<string, Candidate>();
    for (const result of [paintings, drawings]) {
      if (result.status !== "fulfilled") continue;
      for (const item of result.value) {
        const candidate = asClevelandCandidate(item);
        if (candidate) byId.set(candidate.id, candidate);
      }
    }
    return [...byId.values()];
  },

  async fetchById(remoteId) {
    if (!/^[1-9][0-9]{0,9}$/.test(remoteId)) return null;
    const parsed = await readClevelandJson(new URL(`${ORIGIN}/api/artworks/${remoteId}`));
    return asClevelandCandidate(parsed.data);
  },
};
