import index from "../../data/staedel-open-access.json";
import { candidateSchema, type Candidate } from "../paintings";
import { classifySubject } from "../subject";
import { SOURCES, boundedText, dimension, paintingId, type SourceAdapter } from "./source";

// Only official work pages with an image-level Public Domain mark, download
// action, painting classification, and matching museum identifier enter this
// metadata index. See scripts/build-staedel-index.py.
const records = new Map<string, unknown>(index.map((record) => [record.museumId, record]));
const PAGE_SIZE = 8;

export function asStaedelCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (item.pictureCopyright !== "Public Domain" || typeof item.museumId !== "string"
    || !/^[1-9][0-9]{0,11}$/.test(item.museumId)
    || typeof item.image !== "string" || !SOURCES.staedel.imageUrl(item.image)
    || !item.image.endsWith(`/${item.museumId}/thumb-xl.jpg`)) return null;
  const title = boundedText(item.title, 300);
  const parsed = candidateSchema.safeParse({
    id: paintingId("staedel", item.museumId),
    title,
    artist: boundedText(item.artist, 500),
    date: boundedText(item.date, 120),
    sourceName: SOURCES.staedel.sourceName,
    sourceUrl: item.url,
    creditLine: boundedText(item.credit, 700),
    license: "Public Domain Mark 1.0",
    width: dimension(item.width),
    height: dimension(item.height),
    subject: classifySubject(title),
    upstreamImage: item.image,
  });
  return parsed.success ? parsed.data : null;
}

export const staedel: SourceAdapter = {
  id: "staedel",
  rules: SOURCES.staedel,

  async collect(day) {
    const dayIndex = Math.floor(Date.parse(day) / 86_400_000);
    if (!Number.isFinite(dayIndex) || dayIndex < 0) throw new Error("Invalid collection day");
    const pages = Math.ceil(index.length / PAGE_SIZE);
    const start = pages ? dayIndex % pages * PAGE_SIZE : 0;
    return index.slice(start, start + PAGE_SIZE).flatMap((record) => asStaedelCandidate(record) ?? []);
  },

  async fetchById(id) {
    return asStaedelCandidate(records.get(id));
  },
};
