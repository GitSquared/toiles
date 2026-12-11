import index from "../../data/nga-open-access.json";
import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import { SOURCES, SOURCE_PAGE_SIZE, boundedText, paintingId, type SourceAdapter } from "./source";

const COURTESY = "Courtesy National Gallery of Art, Washington";
const records = new Map<number, unknown>(index.artworks.map((record) => [record.objectId, record]));

// The static shortlist joins the NGA's artwork CSV to explicitly open access
// primary images in its published image CSV. License applies to the actual
// photograph, not just the object's age or the dataset’s own CC0 designation.
export function asNgaCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (item.openAccess !== true || typeof item.objectId !== "number"
    || !/^[1-9][0-9]{0,11}$/.test(String(item.objectId))
    || typeof item.imageId !== "string"
    || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.imageId)) return null;
  const credit = boundedText(item.creditLine, 650);
  const title = boundedText(item.title, 300);
  const parsed = candidateSchema.safeParse({
    id: paintingId("nga", item.objectId),
    title,
    artist: boundedText(item.artist, 500),
    date: boundedText(item.date, 120),
    sourceName: SOURCES.nga.sourceName,
    sourceUrl: `https://www.nga.gov/content/ngaweb/Collection/art-object-page.${item.objectId}.html`,
    creditLine: credit ? `${credit}; ${COURTESY}` : COURTESY,
    license: "CC0",
    width: null,
    height: null,
    subject: classifySubject(title),
    originalImage: `https://api.nga.gov/iiif/${item.imageId}/full/max/0/default.jpg`,
    upstreamImage: `https://api.nga.gov/iiif/${item.imageId}/full/1200,/0/default.jpg`,
  });
  return parsed.success ? parsed.data : null;
}

export const nga: SourceAdapter = {
  id: "nga",
  rules: SOURCES.nga,

  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    // A one-position stride across non-overlapping pages works for daily and
    // weekly schedules. The pinned index order is stable across deployments.
    const pages = Math.ceil(index.artworks.length / SOURCE_PAGE_SIZE);
    const start = (dayIndex % pages) * SOURCE_PAGE_SIZE;
    return index.artworks.slice(start, start + SOURCE_PAGE_SIZE)
      .flatMap((record) => asNgaCandidate(record) ?? []);
  },

  async fetchById(remoteId) {
    if (!/^[1-9][0-9]{0,11}$/.test(remoteId)) return null;
    return asNgaCandidate(records.get(Number(remoteId)));
  },
};
