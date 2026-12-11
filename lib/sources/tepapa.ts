import index from "../../data/tepapa-open-access.json";
import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import {
  SOURCES, TE_PAPA_RIGHTS, boundedText, dimension, paintingId, type SourceAdapter,
} from "./source";

// Bounded, metadata-only index. Each row ties the museum's explicit rights
// statement and downloadable flag to one exact official image representation.
const records = new Map<number, unknown>(index.map((item) => [item.objectId, item]));
const PAGE_SIZE = 6;
const ID = /^[1-9][0-9]{0,11}$/;

export function asTePapaCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.objectId !== "number" || !ID.test(String(item.objectId))
    || typeof item.mediaId !== "number" || !ID.test(String(item.mediaId))
    || item.imageRights !== TE_PAPA_RIGHTS || item.downloadable !== true
    || !Array.isArray(item.classification) || !item.classification.includes("works on paper")
    || !item.classification.includes("watercolours")) return null;
  const width = dimension(item.width);
  const height = dimension(item.height);
  const title = boundedText(item.title, 300);
  const caption = boundedText(item.caption, 700);
  if (!width || !height || width / height < 1.1 || !caption) return null;
  const parsed = candidateSchema.safeParse({
    id: paintingId("tepapa", item.objectId),
    title,
    artist: boundedText(item.artist, 500),
    date: boundedText(item.date, 120),
    sourceName: SOURCES.tepapa.sourceName,
    sourceUrl: `https://collections.tepapa.govt.nz/object/${item.objectId}`,
    creditLine: caption,
    license: TE_PAPA_RIGHTS,
    width,
    height,
    subject: classifySubject(title),
    originalImage: `https://iiif.tepapa.govt.nz/iiif/2/${item.mediaId}/info.json`,
    upstreamImage: `https://co3-api-mediastorage.s3.ap-southeast-2.amazonaws.com/${item.mediaId}/preview`,
  });
  return parsed.success ? parsed.data : null;
}

export const tepapa: SourceAdapter = {
  id: "tepapa",
  rules: SOURCES.tepapa,
  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    const pages = Math.ceil(index.length / PAGE_SIZE);
    const start = pages ? dayIndex % pages * PAGE_SIZE : 0;
    return index.slice(start, start + PAGE_SIZE).flatMap((record) => asTePapaCandidate(record) ?? []);
  },
  async fetchById(id) {
    return ID.test(id) ? asTePapaCandidate(records.get(Number(id))) : null;
  },
};
